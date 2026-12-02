import {staffOrders} from './table-orders.js?v=zahlungsarten-1';
let stopOrders;
import {settings} from './config.js';
import { $, db, el, result, watch, sw, alertText, protectedPage, activeStatuses, labels } from './shared.js';
let account, stop, timer, audio, initialized, known;
let rows = [];
let refreshing = false, queued = false;
function ping() {
 if (audio?.state === 'running') {
   const tone = audio.createOscillator(), gain = audio.createGain();
   tone.frequency.value=740;
   gain.gain.setValueAtTime(.15,audio.currentTime);
   gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.45);
   tone.connect(gain).connect(audio.destination);
   tone.start();
   tone.stop(audio.currentTime+.45);
 }
 navigator.vibrate?.([150,75,150]);
}
function render() {
 if (!account) return;
 try { navigator.setAppBadge?.(rows.filter(row=>row.status==='sent').length)?.catch(()=>{}); } catch {}
 for (const [selector, subset] of [['#active',rows.filter(row=>activeStatuses.includes(row.status))],['#closed',rows.filter(row=>!activeStatuses.includes(row.status))]]) {
   $(selector).replaceChildren(...(subset.length ? subset.map(row => {
     const card=el('article','','card');
     const started=new Date(row.created_at);
     const age=Math.max(0,Math.floor(((row.closed_at?Date.parse(row.closed_at):Date.now())-started)/60000));
     card.append(el('h3','Tisch '+row.table_no+' · '+(row.cash_checkout?(row.note==='Kartenzahlung'?'Kartenzahlung':'Barzahlung'):labels[row.kind])),el('p',labels[row.status]+' · '+age+' Min.'));
     if (row.note && !row.cash_checkout) card.append(el('p',row.note));
     const action = row.status==='sent'||row.status==='seen' ? 'accept' : row.status==='accepted'&&row.accepted_by===account.id ? 'close' : '';
     if (action) {
       const button=el('button',action==='accept'?'Annehmen':row.cash_checkout?'Bezahlt':'Abschließen','primary');
       button.onclick=async()=>{
         if(row.cash_checkout && action==='close' && !confirm('Zahlung für Tisch '+row.table_no+' bestätigen?')) return;
         button.disabled=true;try{
         await result(db.rpc('change_request',{p_id:row.id,p_action:action}));
         alertText('');
       }catch(error){alertText(error.message==='PENDING_ORDERS'?'Bitte zuerst alle offenen Bestellungen bearbeiten.':'Anfrage wurde bereits bearbeitet oder die Verbindung ist unterbrochen.');}
       finally{button.disabled=false;refresh();}};
       card.append(button);
     }
     return card;
   }) : [el('p','Keine Anfragen.')]));
 }
}
async function refresh() {
 if (!account) return;
 if (refreshing) {queued=true;return;}
 const current=account;
 refreshing=true;
 try {
   const base=()=>db.from('service_requests').select().order('created_at',{ascending:false});
   const [active,closed]=await Promise.all([result(base().in('status',activeStatuses)),result(base().in('status',['done','cancelled']).limit(30))]);
   if (account !== current) return;
   rows=[...active,...closed];
   const fresh=active.filter(row=>row.status==='sent' && !known.has(row.id));
   if (initialized && active.some(row=>['sent','seen'].includes(row.status) && !known.has(row.id))) ping();
   for (const row of active) known.add(row.id);
   initialized=true;
   render();
   for (const row of fresh) result(db.rpc('change_request',{p_id:row.id,p_action:'see'})).catch(()=>{});
 } catch { if(account===current) alertText('Anfragen konnten nicht aktualisiert werden.'); }
 finally {refreshing=false;if(queued){queued=false;refresh();}}
}
async function browserPush() {
 const registration = await sw;
 if (!registration || !('PushManager' in window) || !('Notification' in window)) throw new Error('device');
 return registration.active ? registration : Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,8000))]);
}
async function pushState() {
 try {
   const registration=await browserPush();
   const current=await registration.pushManager.getSubscription();
   $('#push-state').textContent=current?'Hintergrundmeldungen für dieses Gerät aktiviert.':'Hintergrundmeldungen: '+(Notification.permission==='denied'?'Berechtigung blockiert.':'nicht aktiviert.');
 } catch {$('#push-state').textContent='Hintergrundmeldungen werden hier nicht unterstützt. Auf iOS bitte die App zum Home-Bildschirm hinzufügen.';}
}
async function off(accountId) {
 const registration=await browserPush();
 const sub=await registration.pushManager.getSubscription();
 if (sub) {
   await result(db.from('push_subscriptions').delete().eq('staff_id',accountId).eq('endpoint',sub.endpoint));
   await sub.unsubscribe();
 }
}
async function pushAction(action, button) {
 if (!account) return;
 button.disabled=true;
 try {
   const registration=await browserPush();
   if (action==='enable') {
     if (!settings.vapidPublicKey) throw new Error();
     if (await Notification.requestPermission()!=='granted') throw new Error();
     const key=Uint8Array.from(atob(settings.vapidPublicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
     const sub=await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
     await result(db.from('push_subscriptions').upsert({staff_id:account.id,endpoint:sub.endpoint,subscription:sub.toJSON()}));
   } else if (action==='disable') await off(account.id);
   else {
     const sub=await registration.pushManager.getSubscription();
     if (!sub) throw new Error();
     await result(db.functions.invoke('notify',{body:{action:'test',endpoint:sub.endpoint}}));
   }
   await pushState();
   if (action==='test') $('#push-state').textContent='Testmeldung an diesen Browser gesendet.';
 } catch {await pushState();alertText('Push-Aktion fehlgeschlagen. Berechtigung und Serverkonfiguration prüfen.');}
 finally {button.disabled=false;}
}
$('#sound').onclick=async()=>{try{audio ||= new (window.AudioContext||window.webkitAudioContext)();await audio.resume();ping();$('#sound').textContent='Ton testen';}catch{alertText('Ton konnte nicht aktiviert werden.');}};
for (const action of ['enable','disable','test']) $('#push-'+action).onclick=event=>pushAction(action,event.currentTarget);
protectedPage('is_staff',user=>{
 account=user;initialized=false;known=new Set();
 stopOrders?.();
 stopOrders=staffOrders();
 stop=watch('staff-requests',refresh,online=>{$('#connection').textContent=online?'Live verbunden.':'Live-Verbindung unterbrochen. Die Liste wird regelmäßig erneut geladen.';});
 timer=setInterval(render,15000);
 refresh();
 pushState();
},async()=>{
 const id=account?.id;
 stopOrders?.();
 stop?.();clearInterval(timer);account=null;rows=[];$('#active').replaceChildren();$('#closed').replaceChildren();
 if (id) { try { await off(id); } catch {} }
});
