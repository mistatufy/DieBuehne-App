import {$,db,el,result,alertText,protectedPage} from './shared.js';

const embedded=$('#meetme-admin-panel');
const root=embedded ? $('#meetme-admin-embedded') : $('#meetme-admin');
const feedback=message=>{
 if(embedded) $('#meetme-admin-status').textContent=message;
 else alertText(message);
};
let generation=0;
const rpc=(name,args)=>result(db.rpc(name,args));
const storage=()=>db.storage.from('buehne-meetme');
const dates=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});

function section(title){
 const panel=el('section','','panel');
 panel.append(el('h2',title));
 return panel;
}
function action(label,run){
 const button=el('button',label);
 button.type='button';
 button.onclick=async()=>{
   button.disabled=true;
   try{await run();feedback('Gespeichert.');await render();}
   catch{feedback('Aktion fehlgeschlagen. Bitte aktualisieren und erneut versuchen.');}
   finally{button.disabled=false;}
 };
 return button;
}

async function render(){
 const loadGeneration=++generation;
 const state=await rpc('meetme_admin_state');
 if(loadGeneration!==generation || (embedded && ($('#secure').hidden || !embedded.open))) return;
 const reviews=section('Selfies zur Freigabe');
 for(const photo of state.pending){
   const card=el('article','','card');
   const image=el('img');
   image.alt='Selfie von '+photo.name;
   image.loading='lazy';
   card.append(el('h3',photo.name),image);
   storage().createSignedUrl(photo.path,120).then(({data})=>{
     if(data && card.isConnected)image.src=data.signedUrl;
   }).catch(()=>{});
   card.append(
     action('Freigeben · 10 Punkte',()=>rpc('meetme_review',{p_id:photo.id,p_approve:true})),
     action('Ablehnen',()=>rpc('meetme_review',{p_id:photo.id,p_approve:false}))
   );
   reviews.append(card);
 }
 if(!state.pending.length)reviews.append(el('p','Keine Selfies warten auf Freigabe.'));

 const contest=section('Wettbewerb · 20 € Gutschein');
 const current=state.contests.find(row=>!row.closed_at);
 if(current){
   contest.append(el('p',(current.cadence==='month'?'Monatlich':'Wöchentlich')+' · Ende: '+dates.format(new Date(current.ends_at))));
   if(Date.parse(current.ends_at)<=Date.now()){
     const winner=el('select');
     if(state.leaders.length>1){
       winner.append(...state.leaders.map((row,index)=>new Option(row.name+' · Foto '+(index+1)+' · '+row.votes+' Stimmen',row.id)));
       const label=el('label','Gleichstand: Gewinner auswählen');
       label.append(winner);
       contest.append(label);
     }
     contest.append(action('Wettbewerb auswerten',()=>rpc('meetme_admin_action',{p_action:'close',p_value:winner.value}))); 
   }
 }else{
   const cadence=el('select');
   cadence.append(new Option('Monatlich','month'),new Option('Wöchentlich','week'));
   const label=el('label','Zeitraum');
   label.append(cadence);
   contest.append(label,action('Wettbewerb starten',()=>rpc('meetme_admin_action',{p_action:'start',p_value:cadence.value})));
 }
 for(const row of state.contests.filter(row=>row.closed_at)){
   const card=el('article','','card');
   card.append(el('h3',dates.format(new Date(row.ends_at))),el('p',row.winner_name?'Gewinner: '+row.winner_name:'Keine gültigen Stimmen.'));
   if(row.winner && !row.voucher_issued){
     card.append(action('Gutschein ausgegeben',()=>rpc('meetme_admin_action',{p_action:'voucher',p_value:row.id})));
   }else if(row.voucher_issued)card.append(el('p','Gutschein ausgegeben.'));
   contest.append(card);
 }

 const rooms=section('Tische und Bereiche');
 for(const row of state.rooms){
   const label=el('label','Tisch '+row.table);
   const area=el('select');
   area.append(...['','Bühne','Bar 1','Bar 2'].map(value=>new Option(value||'Die Bühne',value)));
   area.value=row.room||'';
   label.append(area);
   const card=el('div','','card');
   card.append(label,action('Speichern',()=>rpc('meetme_set_room',{p_table:row.table,p_room:area.value})));
   rooms.append(card);
 }
 reviews.dataset.meetmeView='reviews';
 contest.dataset.meetmeView='contest';
 rooms.dataset.meetmeView='rooms';
 root.replaceChildren(reviews,contest,rooms);
}

async function openMeetMe(){
 try{await render();}catch{feedback('MeetMe-Verwaltung konnte nicht geladen werden.');}
}
function clear(){
 generation++;
 root.replaceChildren();
 feedback('');
}
if(embedded){
 const secure=$('#secure');
 embedded.addEventListener('toggle',()=>{
   if(embedded.open && !secure.hidden) openMeetMe();
 });
 new MutationObserver(()=>{
   if(secure.hidden){
     embedded.open=false;
     clear();
   }else if(embedded.open) openMeetMe();
 }).observe(secure,{attributes:true,attributeFilter:['hidden']});
}else if(root){
 protectedPage('is_admin',openMeetMe,clear);
}
