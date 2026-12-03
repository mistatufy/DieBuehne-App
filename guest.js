import {guestOrders} from './table-orders.js?v=zahlungsarten-1';
import {settings} from './config.js';
import { $, db, el, result, watch, alertText, image, kinds, activeStatuses } from './shared.js';

function readQr() {
 const url = new URL(location.href);
 const code = new URLSearchParams(url.hash.slice(1)).get('code');
 if (code === null) return null;
 history.replaceState(null,'',url.pathname + url.search + '#home');
 return {table:url.searchParams.get('table'),code};
}
const initialQr = readQr();
const orders = guestOrders();
const locales = ['de','en','hu','cs'];
let locale = 'de';
try { locale = localStorage.getItem('buehne-language') || 'de'; } catch {}
if (!locales.includes(locale)) locale = 'de';
let words = {};
let languageLoad = 0;
let items = [], offers = [], venue = {}, session = null, request = null, humanToken = null;
let loading = false;
let qrError = '';
let onlineData = false;
const t = key => words[key] || key;
const dateFormat = () => new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'Europe/Berlin'});
const money = cents => new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'}).format(cents/100);
const dateKey = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
const form = $('#request-form');
const status = $('#request-status');
const sendButtons = [...form.querySelectorAll('button'),$('#cancel')];
function text(selector,value) { $(selector).textContent=value; }
async function language(next) {
 const generation = ++languageLoad;
 let dictionary;
 try {
   const response = await fetch('./locales/' + next + '.json');
   if (!response.ok) throw new Error();
   dictionary = await response.json();
 } catch {
   if (next !== 'de') return language('de');
   text('#alert','Die Sprachdatei konnte nicht geladen werden.');
   return;
 }
 if (generation !== languageLoad) return;
 words = dictionary;
 locale = next;
 document.documentElement.lang = next;
 $('#locale').value = next;
 try { localStorage.setItem('buehne-language',next); } catch {}
 document.querySelectorAll('[data-i]').forEach(node => { node.textContent = t(node.dataset.i); });
 const selected = form.elements.kind.value || 'service';
 form.elements.kind.replaceChildren(...kinds.map(key => new Option(t(key),key)));
 form.elements.kind.value = selected;
 for (const [field, values] of Object.entries({payment:['cash','cardPayment'],split:['together','separate']})){
   const select=form.elements[field];
   const previous=select.value;
   select.replaceChildren(new Option(t('unspecified'),''),...values.map(key=>new Option(t(key),key)));
   select.value=previous;
 }
 renderContent();
 renderService();
}
function isDrinkCategory(category){
 const words=category.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu,'');
 return /getrank|getraenk|bier|weine?|shots?|softdrinks?|cocktails?|mocktails?|longdrinks?|heissgetrank|kaffee|cafe|espresso|cappuccino|spirituosen|schnaps|whisk|vodka|aperiti|prosecco|champagner|\b(tee|tequila|gin|rum|sekt|wasser|saft|safte|cola|limo|limonade|energy|schorle|cider|radler|alkoholfrei|drinks)\b/u.test(words);
}
let lastCard;
function renderMenu() {
 const drinks=location.hash==='#drinks';
 const entries=items.filter(item=>isDrinkCategory(item.category)===drinks);
 const filter=$('#category');
 const previous=lastCard===drinks?filter.value:'';
 if(lastCard!==drinks) $('#search').value='';
 lastCard=drinks;
 const options=[...new Set(entries.map(item=>item.category))];
 filter.replaceChildren(new Option(t('all'),''),...options.map(name=>new Option(name,name)));
 filter.value=options.includes(previous)?previous:'';

 const query = $('#search').value.toLocaleLowerCase(locale).trim();
 const category = $('#category').value;
 const cards = entries.filter(item => (!category || item.category===category) &&
   [item.name,item.description,item.category].join(' ').toLocaleLowerCase(locale).includes(query)).map(item => {
   const card = el('article','','card');
   image(item.image_url,card);
   card.append(el('h3',item.name),el('p',money(item.price_cents),'price'),el('p',item.description));
   for (const key of ['allergens','additives','options']) if (item[key]) card.append(el('p',t(key) + ' · ' + item[key]));
   if (!item.available) card.append(el('p',t('unavailable')));
   else if (session && Date.parse(session.expires_at)>Date.now()) card.append(orders.button(item));
   return card;
 });
 $('#items').replaceChildren(...(cards.length ? cards : [el('p',t(onlineData?'noItems':'dataOffline'))]));
}
function offerCard(offer) {
 const card = el('article','','card');
 image(offer.image_url,card);
 card.append(el('h3',offer.name),el('p',money(offer.price_cents),'price'),
   el('p',dateFormat().format(new Date(offer.offer_date+'T12:00:00Z'))+' · '+offer.starts.slice(0,5)+'–'+offer.ends.slice(0,5)));
 for (const key of ['side','description','drink']) if (offer[key]) card.append(el('p',offer[key]));
 return card;
}
function renderContent() {
 const today = dateKey();
 const offer = offers.find(item => item.offer_date === today);
 const later = offers.filter(item => item.offer_date > today);
 $('#offer').replaceChildren(offer ? offerCard(offer) : el('p',t(onlineData?'noOffer':'dataOffline')));
 $('#future-offers').replaceChildren(...(later.length ? later.map(offerCard) : [el('p',t(onlineData?'noFuture':'dataOffline'))]));
 const weekday = new Intl.DateTimeFormat('en',{weekday:'short',timeZone:'Europe/Berlin'}).format(new Date()).toLowerCase();
 const hour = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Berlin'}).format(new Date());
 const schedule = venue.hours_week || {};
 const open = Array.isArray(schedule[weekday]) && schedule[weekday].some(([from,to])=>hour>=from && hour<to);
 text('#venue-hours',[Object.keys(schedule).length?t(open?'open':'closed'):'',venue.hours].filter(Boolean).join(' · '));
 text('#venue-events',venue.events_text || t(onlineData?'noEvents':'dataOffline'));
 text('#venue-news',venue.news || '');
 text('#venue-promotion',venue.promotion || '');
 $('#news-panel').hidden = !(venue.news || venue.promotion);
 renderMenu();
}
function renderService() {
 const verified = !!session && Date.parse(session.expires_at)>Date.now();
 const active = request && activeStatuses.includes(request.status);
 text('#table-state',verified ? t('atTable')+' '+session.table_no : t(qrError || 'scan'));
 form.hidden = !verified || !!active;
 status.textContent = request ? t(request.status) : '';
 $('#cancel').hidden = !active;
 sendButtons.forEach(button => {button.disabled=loading || !navigator.onLine;});
}
async function loadContent() {
 if (!db) { alertText(t('dataOffline')); return; }
 try {
   [items,offers,venue] = await Promise.all([
     result(db.from('menu_items').select().order('category').order('name')),
     result(db.from('daily_offers').select().gte('offer_date',dateKey()).order('offer_date').limit(30)),
     result(db.from('venue_content').select().eq('id',1).single())
   ]);
   onlineData = true;
   await language(locale);
 } catch { alertText(t('dataOffline')); }
}
let refreshGeneration = 0;
function applyTableSession(next) {
 const previousTable = session?.table_no;
 session = next;
 const table = session && Date.parse(session.expires_at)>Date.now() ? session.table_no : null;
 if (previousTable !== table || table && !document.querySelector('#items button')) renderMenu();
 orders.setTable(table);
}
async function refreshRequest() {
 const generation = ++refreshGeneration;
 const [requests, tableSession] = await Promise.allSettled([
   result(db.from('service_requests').select().order('created_at',{ascending:false}).limit(1)),
   result(db.from('table_sessions').select().maybeSingle())
 ]);
 if (generation !== refreshGeneration) return;
 if (tableSession.status==='fulfilled') applyTableSession(tableSession.value);
 if (requests.status==='fulfilled') request = requests.value[0] || null;
 if (requests.status==='rejected' || tableSession.status==='rejected') alertText(t('network'));
 renderService();
}
let stopWatching;
async function startSession(qr) {
 if (!db) return;
 const {table,code}=qr || {};
 if (qr) {
   qrError='';
 }
 try {
   let auth = (await result(db.auth.getSession())).session;
   if (code && table && !auth) {
     if (settings.turnstileSiteKey) {
       humanToken = await captcha();
     }
     auth = (await result(db.auth.signInAnonymously({options:{captchaToken:humanToken || undefined}}))).session;
   }
   if (!auth) return;
   if (code && table) {
     try {
       applyTableSession(await result(db.rpc('join_table',{p_table:Number(table),p_code:code})));
       if(window.confirm('MeetMe aktivieren? Andere aktive Gäste sehen deinen Anzeigenamen und deinen Bereich erst, wenn du dich sichtbar machst.')){
         try{
           const pass=await result(db.rpc('meetme_make_pass'));
           localStorage.setItem('buehne-meetme-pass',pass);
           location.href='./meetme.html';
           return;
         }catch{alertText('MeetMe konnte nicht geöffnet werden.');}
       }
     }
     catch { qrError='invalid'; }
   }
   await refreshRequest();
   stopWatching?.();
   stopWatching=watch('guest-requests',refreshRequest);
 } catch {
   qrError='network';
   renderService();
 }
}
function captcha() {
 return new Promise((resolve,reject) => {
   const slot=el('div');
   $('#table-state').after(slot);
   const script=el('script');
   script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
   script.onerror=reject;
   script.onload=()=>window.turnstile.ready(()=>window.turnstile.render(slot,{sitekey:settings.turnstileSiteKey,callback:token=>{slot.remove();resolve(token);},'error-callback':()=>{slot.remove();reject(new Error());}}));
   document.head.append(script);
 });
}
function requestNote(kind) {
 const note=form.elements.note.value.trim();
 if (kind!=='bill') return note;
 const payment={cash:'Barzahlung',cardPayment:'Kartenzahlung'}[form.elements.payment.value];
 const split={together:'Gemeinsam bezahlen',separate:'Getrennt bezahlen'}[form.elements.split.value];
 return [payment,split,note].filter(Boolean).join(' · ').slice(0,240);
}
async function requestAction(action, kind) {
 if (!db || loading || !navigator.onLine) return;
 loading = true;
 alertText('');
 renderService();
 ++refreshGeneration;
 try {
   request = await result(action === 'send' ? db.rpc('send_request',{p_kind:kind,p_note:requestNote(kind)}) :
     db.rpc('change_request',{p_id:request.id,p_action:'cancel'}));
   if (action === 'send') form.elements.note.value='';
 } catch (error) {
   const keys = {SESSION_REQUIRED:'scan',TABLE_ACTIVE:'tableActive',COOLDOWN:'cooldown',REQUEST_CHANGED:'changed'};
   alertText(t(keys[error.message] || 'network'));
 } finally {
   loading=false;
   renderService();
   refreshRequest();
 }
}
$('#locale').onchange = event => language(event.target.value);
$('#category').onchange = renderMenu;
$('#search').oninput = renderMenu;
form.onsubmit = event => {event.preventDefault();requestAction('send',form.elements.kind.value);};
$('#call-now').onclick = () => requestAction('send','service');
$('#bill').onclick = () => requestAction('send','bill');
$('#cancel').onclick = () => requestAction('cancel');
window.addEventListener('offline',()=>{alertText(t('network'));renderService();});
window.addEventListener('online',()=>{alertText('');renderService();loadContent();});
await language(locale);
loadContent();
startSession(initialQr);
window.addEventListener('hashchange',()=>{
 renderMenu();
 const qr=readQr();
 if(qr)startSession(qr);
});
setInterval(()=>{renderService();renderContent();},60000);