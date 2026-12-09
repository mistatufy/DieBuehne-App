import {settings} from './config.js';

const root=document.querySelector('#rpg-app');
const status=document.querySelector('#rpg-status');
const names={karaoke:'Karaoke sabotieren',work:'Schicht übernehmen',dart:'Dart werfen',gossip:'Stammtisch belauschen',search:'Fundbüro durchwühlen',stage:'Auf die Bühne gehen',deal:'Kuriositäten handeln',duel:'Duell annehmen',quest:'Auftrag suchen',secret:'Geheimtür öffnen'};
const creditFormat=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2});
const credits=amount=>creditFormat.format(amount/100)+' Credits';
const tabs={aktionen:'Geschichte',aufgaben:'Aufgaben',ausstattung:'Ausrüstung',rangliste:'Rangliste',logbuch:'Logbuch'};
const ranks=['Theken-Nobody','Brezenpraktikant','Stammtischflüsterer','Dorflegende','Kneipengott'];
let view='aktionen', data, db, busy=false, latestStory, retry, selectedChoice;

function el(tag,text='',className=''){
 const e=document.createElement(tag);
 e.textContent=text;
 if(className)e.className=className;
 return e;
}
function portrait(id, boss=false){
 const ids=boss?['diamant','rolla']:['portrait','deckel','schurz','hut','kelle','haumich','diamant','hose','rolla'];
 const slot=ids.indexOf(id);
 if(slot<0)return null;
 const art=el('span','',boss?'rpg-art rpg-boss-art':'rpg-art');
 art.style.backgroundPosition=boss?(slot*100)+'% 0':(slot%3*50)+'% '+(Math.floor(slot/3)*50)+'%';
 art.setAttribute('aria-hidden','true');
 return art;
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
 NOT_ENOUGH_CASH:'Deine Credits reichen dafür nicht.',
 SCENE_CHANGED:'Die Szene hat sich geändert. Aktualisiere den Spielstand.',
 FIGHT_ACTIVE:'Beende zuerst den Bosskampf.',
 BOSS_LEVEL_REQUIRED:'Deine Stufe reicht für diesen Boss noch nicht.',
 ITEM_OWNED:'Das Stück hast du schon.',
 ITEM_MISSING:'Dieses Stück ist nicht in deinem Inventar.',
 QUEST_ACTIVE:'Erledige erst deinen laufenden Auftrag.',
 MEETME_PROFILE_REQUIRED:'Speichere zuerst deinen Anzeigenamen in MeetMe.'
 }[error.message] || 'Verbindung fehlgeschlagen. Versuch es erneut.';
}
async function request(command='state',value=''){
 if(busy)return;
 busy=true;
 const mutating=['act','buy','equip','sell','boss_start','boss_turn','boss_leave'].includes(command);
 const nonce=mutating && retry?.command===command && retry.value===value?retry.nonce:mutating?crypto.randomUUID():null;
 const focused=document.activeElement;
 if(focused instanceof HTMLButtonElement)focused.disabled=true;
 try{
   const response=await db.rpc('buehne_rpg',{p_command:command,p_value:value,p_nonce:nonce});
   if(response.error)throw response.error;
   const result=response.data;
   retry=null;
   if(command==='act'){
     selectedChoice=null;
     latestStory=result.message || result.player.journal[0];
   }
   status.textContent=command==='act'?'':result.message || '';
   data=result;
   render();
 }catch(error){
   if(error.message==='MEETME_PROFILE_REQUIRED')showSignIn();
   else if(error.message==='SCENE_CHANGED'){
     busy=false;
     await request();
   }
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
   ['Level',level],['XP',p.xp],['Energie',p.energy+' / '+capacity],['Guthaben',credits(p.cash)],['Stufenbonus','+'+Math.min(7,Math.floor((level-1)/2))],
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
 content.append(portrait('portrait'),el('h2',rank),el('p','Zum nächsten Level'),bar,dl,el('p','+1 Energie alle 3 Minuten. Alle zwei Stufen steigt dein W20-Bonus bis +7. Bosskämpfe werden ab Stufe 3, 7, 10 und 14 freigeschaltet.'));
 return content;
}
function bossFight(fight){
 const arena=el('section','','rpg-arena');
 const health=el('div','','rpg-grid');
 for(const [label,hp,max] of [['Du',fight.hero,fight.hero_max],['Boss',fight.foe,fight.foe_max]]){
   const stat=el('div');
   const meter=el('progress');
   meter.max=max;
   meter.value=hp;
   meter.setAttribute('aria-label',label+' Lebenspunkte');
   stat.append(el('strong',label+' · '+hp+'/'+max+' LP'),meter);
   health.append(stat);
 }
 const warning={
   heavy:'Der Boss holt weit aus. Eine erfolgreiche Parade ermöglicht einen Konter.',
   guard:'Der Boss geht in Deckung. Ein Trick kann seine Deckung brechen.',
   feint:'Der Boss täuscht an. Ein direkter Treffer verursacht 4 Schaden.'
 };
 const bossArt=portrait(data.scene.choices.find(choice=>choice.boss)?.boss?.loot,true);
 if(bossArt)arena.append(bossArt);
 arena.append(el('h2',fight.label),health,el('h3','Runde '+fight.round),el('p',warning[fight.intent]));
 if(fight.result){
   const r=fight.result;
   const result=el('p','Letzte Probe · '+r.die+' + '+r.bonus+' gegen '+r.target+' · '+(r.success?'Gelungen':'Misslungen'));
   result.setAttribute('role','status');
   arena.append(result);
 }
 const moves=el('div','','rpg-grid');
 for(const [id,label] of [['attack','Angriff würfeln'],['guard','Parade würfeln'],['trick','Trick würfeln']])
   moves.append(button(label,()=>request('boss_turn',id)));
 arena.append(moves,button('Kampf aufgeben',()=>{
   if(window.confirm('Kampf aufgeben? Die eingesetzte Energie ist verbraucht.'))request('boss_leave');
 }));
 return arena;
}
function actions(p){
 if(p.fight)return bossFight(p.fight);
 const area=el('section','','rpg-chapter');
 if(p.last_roll){
   const {die,bonus,target,success,label}=p.last_roll;
   const result=el('div','','rpg-roll '+(success?'rpg-roll-win':'rpg-roll-loss'));
   const detail=el('div');
   detail.append(el('strong',p.last_roll.boss?(success?'Boss besiegt':'Bosskampf verloren'):
      (success?'Probe bestanden':'Probe misslungen')),
      el('p',label+' · W20: '+die+' + '+bonus+' Bonus · Ziel '+target));
   result.append(el('span',die,'rpg-die'),detail);
   const recap=el('div','','rpg-recap');
   recap.setAttribute('role','status');
   recap.append(result,el('p',p.last_roll.story || latestStory || p.journal[0] || '','rpg-story'));
   area.append(recap);
 }
 const scene=data.scene;
 area.append(el('h2',scene.title),el('p',scene.story));
 const choices=el('div','','rpg-grid');
 let available=0;
 for(const {id,label,energy,target,boss} of scene.choices){
   if(id==='quest' && p.quest)continue;
   const locked=boss && Math.floor(p.xp/100)+1<boss.level;
   const disabled=Boolean(locked || p.energy<energy);
   if(!disabled)available++;
   const option=button('',()=>{
     selectedChoice={scene:scene.title,id};
     render();
     root.querySelector('.rpg-dicebox button')?.focus();
   },disabled);
   option.append(el('strong',label),el('small',energy+' Energie · '+
     (boss?'Stufe '+boss.level:'Ziel '+target)+(locked?' erforderlich':'')));
   choices.append(option);
 }
 area.append(choices);
 const selected=selectedChoice?.scene===scene.title && scene.choices.find(choice=>choice.id===selectedChoice.id);
 if(selected){
   const dicebox=el('section','','rpg-dicebox');
   const bossArt=portrait(selected.boss?.loot,true);
   if(bossArt)dicebox.append(bossArt);
   dicebox.append(el('h3',selected.label),
     el('p',selected.boss?selected.energy+' Energie für den gesamten Kampf.':
       'Ziel '+selected.target+' · '+selected.energy+' Energie für den Versuch.'),
     button(selected.boss?'Bosskampf starten':'W20 würfeln',()=>{
       if(selected.boss)selectedChoice=null;
       request(selected.boss?'boss_start':'act',selected.id);
     },p.energy<selected.energy),
     button('Andere Entscheidung',()=>{selectedChoice=null;render();}));
   area.append(dicebox);
 }
 if(!available)area.append(el('p','Verschnaufpause. Alle drei Minuten kommt ein Energiepunkt zurück.'));
 return area;
}
function tasks(p){
 const area=el('div');
 const board=data.level_task_board;
 if(board){
   area.append(el('h3','Stufenaufgaben · Stufe '+board.level));
   if(board.tasks.length){
     const list=el('ul','','rpg-level-tasks');
     for(const task of board.tasks){
       const entry=el('li');
       entry.append(el('strong',task.title),
         el('p',names[task.action]+' · '+task.progress+'/'+task.goal+' erfolgreiche Proben'),
         el('small',task.progress>=task.goal?'Abgeschlossen · Belohnung erhalten':
           'Belohnung · '+task.xp+' XP und '+credits(task.credits)));
       list.append(entry);
     }
     area.append(list,el('p','Spiele die Geschichte weiter. Die passende erfolgreiche Probe zählt automatisch.'));
   }else{
     area.append(el('p','Deine bisherigen Stufenaufgaben sind erledigt. Die nächsten öffnen sich auf Stufe '+board.level+'.'));
   }
 }
 area.append(el('h3','Tagesaufgabe'),el('p',names[data.daily_target]+' · '+p.daily_progress+'/3'));
 area.append(el('p',p.daily_progress===3?'Abgeschlossen. Morgen gibt es eine neue Aufgabe.':'Belohnung: 25 XP und '+credits(180)+'.'));
 area.append(el('h3','Auftrag'));
 if(p.quest){
   area.append(el('p',p.quest.story),el('p',names[p.quest.target]+' · '+p.quest.progress+'/'+p.quest.goal),
      el('p','Erfolgreiche Proben in der Geschichte zählen für deinen Auftrag.'));
 }else area.append(el('p','Neue Aufträge tauchen in der Geschichte auf.'));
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
     const itemArt=portrait(g.id);
     if(itemArt)card.append(itemArt);
     card.append(el('h4',g.title),el('p',g.rarity+' · Schutz +'+g.defense+' · Glück +'+g.luck+' · Charisma +'+g.charisma));
     card.append(own?button(equipped?'Ablegen':'Anlegen',()=>request('equip',equipped?'':g.id)):
       button('Kaufen · '+credits(g.price),()=>request('buy',g.id),p.cash<g.price));
     if(own){
       const amount=g.price===null?1600:Math.floor(g.price*35/100);
       card.append(button('Verkaufen · '+credits(amount),()=>{
         const confirm=button('Verkauf bestätigen',()=>request('sell',g.id));
         const cancel=button('Abbrechen',render);
         const confirmation=el('div','','rpg-grid');
         confirmation.append(confirm,cancel);
         card.lastElementChild.replaceWith(confirmation);
         confirm.focus();
       }));
     }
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
 if(p && data.rules_version!==3){
   root.replaceChildren(el('p','Das Regel-Update für dieses Spiel wird noch eingerichtet.'));
   return;
 }
 if(!p){
   root.replaceChildren(portrait('portrait'),el('p','Du hast 5 Credits und null Ansehen. Dein Anzeigename aus MeetMe erscheint in der Spielrangliste.'),
     el('p','Credits und XP gehören nur zum Spiel.'),button('Charakter erstellen',()=>request('start')));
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

