import {$,db,el,result} from './shared.js';
const isoDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'});
const month=$('#event-month');
const list=$('#event-list');
month.value=isoDay.format(new Date()).slice(0,7);
let revision=0;
async function load(){
 const current=++revision;
 if(!db){list.textContent='Veranstaltungen sind derzeit nicht verfügbar.';return;}
 if(!/^\d{4}-\d{2}$/.test(month.value)){list.textContent='Bitte wähle einen Monat.';return;}
 const start=month.value+'-01';
 const [year,number]=month.value.split('-').map(Number);
 const next=new Date(Date.UTC(year,number,1)).toISOString().slice(0,10);
 try{
   const events=await result(db.from('buehne_events').select().eq('published',true).gte('event_day',start).lt('event_day',next).order('event_day').order('event_time'));
   if(current!==revision)return;
   list.replaceChildren(...(events.length?events.map(event=>{
     const card=el('article','','panel card');
     if(event.image_path){
       const photo=el('img');
       photo.src=db.storage.from('buehne-event-images').getPublicUrl(event.image_path).data.publicUrl;
       photo.alt='';photo.loading='lazy';
       card.append(photo);
     }
     const day=new Intl.DateTimeFormat('de-DE',{dateStyle:'full',timeZone:'UTC'}).format(new Date(event.event_day+'T12:00:00Z'));
     card.append(el('h2',event.title),el('p',day+' · '+event.event_time.slice(0,5)+' Uhr'));
     if(event.description)card.append(el('p',event.description));
     if(event.event_day>=isoDay.format(new Date())){
       const action=el('a','Tisch reservieren','button primary');
       action.href='./tischplan.html?event='+encodeURIComponent(event.id)+'#reservation-title';
       card.append(action);
     }
     return card;
   }):[el('p','Keine Veranstaltungen in diesem Monat.')]));
 }catch{if(current===revision)list.textContent='Veranstaltungen konnten nicht geladen werden.';}
}
month.onchange=load;
load();