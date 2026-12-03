import {settings} from './config.js';

const root=document.querySelector('#rpg-app');
const status=document.querySelector('#rpg-status');
const names={karaoke:'Karaoke sabotieren',work:'Schicht übernehmen',dart:'Dart werfen',gossip:'Stammtisch belauschen',search:'Fundbüro durchwühlen',stage:'Auf die Bühne gehen',deal:'Kuriositäten handeln',duel:'Duell annehmen',quest:'Auftrag suchen',secret:'Geheimtür öffnen'};
const cost={duel:5,quest:2,secret:6};
const money=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const euros=cents=>money.format(cents/100);
const tabs={aktionen:'Aktionen',aufgaben:'Aufgaben',ausstattung:'Ausrüstung',rangliste:'Rangliste',logbuch:'Logbuch'};
const ranks=['Theken-Nobody','Brezenpraktikant','Stammtischflüsterer','Dorflegende','Kneipengott'];
let view='aktionen', data, db, busy=false, latestStory, retry;

function el(tag,text='',className=''){
 const e=document.createElement(tag);
 e.textContent=text;
 if(className)e.className=className;
 return e;
}
function button(label,run,disabled=false){
 const e=el('button',label);
 e.type='button';
 e.disabled=disabled;
 e.onclick=run;
 return e;
}
function link(label,href){
 const a=el('a',label,'button');
 a.href=href;
 return a;
}
function showSignIn(){
 const p=el('p','Speichere zuerst einen Anzeigenamen in deinem MeetMe-Profil. Der Spielstand bleibt mit diesem Profil verbunden.');
 root.replaceChildren(p,link('MeetMe öffnen','./meetme.html'));
}
function message(error){
 return {
 NOT_ENOUGH_ENERGY:'Zu wenig Energie. Alle drei Minuten kommt ein Punkt zurück.',
 NOT_ENOUGH_CASH:'Dein Spielgeld reicht dafür nicht.',
 ITEM_OWNED:'Das Stück hast du schon.',
 ITEM_MISSING:'Dieses Stück ist nicht in deinem Inventar.',
 QUEST_ACTIVE:'Erledige erst deinen laufenden Auftrag.',
 SECRET_LOCKED:'Die Geheimtür öffnet sich ab 5 Glück.',
 MEETME_PROFILE_REQUIRED:'Speichere zuerst deinen Anzeigenamen in MeetMe.'
 }[error.message] || 'Verbindung fehlgeschlagen. Versuch es erneut.';
}
async function request(command='state',value=''){
 if(busy)return;
 busy=true;
 const mutating=['act','buy','equip'].includes(command);
 const nonce=mutating && retry?.command===command && retry.value===value?retry.nonce:mutating?crypto.randomUUID():null;
 const focused=document.activeElement;
 if(focused instanceof HTMLButtonElement)focused.disabled=true;
 try{
   const response=await db.rpc('buehne_rpg',{p_command:command,p_value:value,p_nonce:nonce});
   if(response.error)throw response.error;
   const result=response.data;
   retry=null;
   if(command==='act'){
     latestStory=result.message || result.player.journal[0];
   }
   status.textContent=command==='act'?(latestStory || ''):result.message || '';
   data=result;
   render();
 }catch(error){
   if(error.message==='MEETME_PROFILE_REQUIRED')showSignIn();
   else{
     if(mutating && !error.code)retry={command,value,nonce};
     status.textContent=message(error);
   }
 }finally{
   busy=false;
   if(focused instanceof HTMLButtonElement && focused.isConnected)focused.disabled=false;
 }
}
function stats(p){
 const level=Math.floor(p.xp/100)+1;
 const rank=ranks[Math.min(ranks.length-1,Math.floor(p.respect/20))];
 const capacity=Math.min(60,30+(level-1)*2);
 const dl=el('dl','','rpg-stats');
 for(const [name,value] of [
   ['Level',level],['XP',p.xp],['Energie',p.energy+' / '+capacity],['Spielgeld',euros(p.cash)],
   ['Glück',p.luck],['Charisma',p.charisma],['Ansehen',p.respect]
 ]){
   const item=el('div');
   item.append(el('dt',name),el('dd',value));
   dl.append(item);
 }
 const content=el('div');
 const bar=el('progress');
 bar.max=100;
 bar.value=p.xp%100;
 bar.setAttribute('aria-label','Fortschritt zum nächsten Level');
 content.append(el('h2',rank),el('p','Zum nächsten Level'),bar,dl,el('p','+1 Energie alle 3 Minuten.'));
 return content;
}
function actions(p){
 const area=el('div');
 if(latestStory || p.journal[0])area.append(el('p',latestStory || p.journal[0],'rpg-story'));
 const grid=el('div','','rpg-grid');
 for(const [id,title] of Object.entries(names)){
   if(id==='quest' || (id==='secret' && p.luck<5))continue;
   grid.append(button(title+' · '+(cost[id]||3)+' Energie',()=>request('act',id)));
 }
 area.append(grid);
 return area;
}
function tasks(p){
 const area=el('div');
 area.append(el('h3','Tagesaufgabe'),el('p',names[data.daily_target]+' · '+p.daily_progress+'/3'));
 area.append(el('p',p.daily_progress===3?'Abgeschlossen. Morgen gibt es eine neue Aufgabe.':'Belohnung: 25 XP und '+euros(350)+' Spielgeld.'));
 area.append(el('h3','Auftrag'));
 if(p.quest){
   area.append(el('p',p.quest.story),el('p',names[p.quest.target]+' · '+p.quest.progress+'/'+p.quest.goal),
      button(names[p.quest.target],()=>request('act',p.quest.target)));
 }else area.append(button('Zufälligen Auftrag suchen · 2 Energie',()=>request('act','quest')));
 return area;
}
function equipment(p){
 const area=el('div');
 for(const [title,entries] of [
   ['Inventar',data.gear.filter(item=>p.inventory.includes(item.id))],
   ['Laden',data.gear.filter(item=>item.price!==null && !p.inventory.includes(item.id))]
 ]){
   area.append(el('h3',title));
   if(!entries.length)area.append(el('p',title==='Inventar'?'Deine Taschen sind leer.':'Du besitzt bereits alle angebotenen Stücke.'));
   for(const g of entries){
     const card=el('article','','card');
     const own=p.inventory.includes(g.id);
     const equipped=p.equipped===g.id;
     card.append(el('h4',g.title),el('p',g.rarity+' · Schutz +'+g.defense+' · Glück +'+g.luck+' · Charisma +'+g.charisma));
     card.append(own?button(equipped?'Ablegen':'Anlegen',()=>request('equip',equipped?'':g.id)):
       button('Kaufen · '+euros(g.price),()=>request('buy',g.id),p.cash<g.price));
     area.append(card);
   }
 }
 return area;
}
function leaderboard(){
 const area=el('div');
 const list=el('ol');
 for(const entry of data.leaderboard){
   list.append(el('li',entry.nickname+(entry.own?' (du)':'')+' · '+entry.respect+' Ansehen · '+entry.xp+' XP'));
 }
 area.append(el('p','Die besten 25 nach Ansehen. Bei Gleichstand entscheiden die XP.'),list);
 return area;
}
function journal(p){
 const area=el('div');
 const milestones=[
   [p.actions>=1,'Erste Blamage'],[p.wins>=1,'Rollator-Rivale'],[p.secrets>=1,'Hinterzimmer-Archäologe'],
   [p.quests>=3,'Amtlich bestellter Auftragserlediger'],[p.inventory.length>=5,'Fundbüro mit Puls'],[p.respect>=80,'Kneipengott']
 ];
 area.append(el('h3','Erfolge'));
 const achievements=el('ul');
 for(const [unlocked,title] of milestones)achievements.append(el('li',(unlocked?'✓ ':'Noch offen: ')+title));
 const history=el('ol');
 for(const event of p.journal)history.append(el('li',event));
 area.append(achievements,el('h3','Letzte Ereignisse'),history);
 return area;
}
function render(){
 const p=data.player;
 if(!p){
   root.replaceChildren(el('p','Du hast 5 € Spielgeld und null Ansehen. Dein Anzeigename aus MeetMe erscheint in der Spielrangliste.'),
     el('p','Spielgeld und XP gehören nur zum Spiel.'),button('Charakter erstellen',()=>request('start')));
   return;
 }
 const menu=el('div','','rpg-tabs');
 for(const [id,label] of Object.entries(tabs)){
   const tab=button(label,()=>{
     view=id;
     render();
     root.querySelector('[aria-pressed="true"]')?.focus();
     if(id==='rangliste')request('state');
   });
   tab.setAttribute('aria-pressed',String(view===id));
   menu.append(tab);
 }
 const panel={aktionen:actions,aufgaben:tasks,ausstattung:equipment,rangliste:leaderboard,logbuch:journal}[view](p);
 root.replaceChildren(stats(p),menu,panel,button('Spielstand aktualisieren',()=>request('state')));
}
try{
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.1/+esm');
 db=createClient(settings.url,settings.publishableKey,{auth:{storageKey:'buehne-meetme-account',flowType:'pkce',detectSessionInUrl:false}});
 const {data:sessionInfo,error}=await db.auth.getSession();
 if(error)throw error;
 if(!sessionInfo.session)showSignIn();
 else{
   await request();
   setInterval(()=>{if(!document.hidden && document.activeElement===document.body)request();},60000);
 }
}catch{
 root.replaceChildren(el('p','Das Spiel konnte nicht geladen werden.'),button('Neu laden',()=>location.reload()));
}
