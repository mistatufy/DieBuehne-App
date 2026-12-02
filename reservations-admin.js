import { db, el, result, alertText } from './shared.js';

const labels={pending:'Angefragt',confirmed:'Bestätigt',declined:'Abgelehnt',cancelled:'Storniert'};
const format=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
export function reservationEditor(){
 const panel=el('section','','panel');
 panel.append(el('h2','Tischreservierungen'));
 const refresh=el('button','Aktualisieren');
 const list=el('div');
 panel.append(refresh,list);
 async function load(){
   refresh.disabled=true;
   try {
     const now=new Date().toISOString();
     const rows=await result(db.from('table_reservations').select().gte('ends_at',now).order('starts_at'));
     list.replaceChildren(...(rows.length?rows.map(row=>{
       const card=el('article','','card');
       card.append(el('h3','Tisch '+row.table_no+' · '+labels[row.status]),
         el('p',format.format(new Date(row.starts_at))+' · '+row.party_size+' Personen'),
         el('p',row.guest_name));
       const email=el('a',row.guest_email);
       email.href='mailto:'+encodeURIComponent(row.guest_email).replace('%40','@');
       card.append(email);
       const actions=el('div','','actions');
       const choices=row.status==='pending'?[['confirmed','Bestätigen'],['declined','Ablehnen']]:row.status==='confirmed'?[['cancelled','Stornieren']]:[];
       for(const [next,label] of choices){
         const button=el('button',label);
         button.onclick=async()=>{
           actions.querySelectorAll('button').forEach(control=>{control.disabled=true;});
           try {
             await result(db.rpc('review_table_reservation',{p_id:row.id,p_status:next}));
             alertText('Status gespeichert. Bitte informiere den Gast per E-Mail.');
             await load();
           } catch(error){
             alertText(error.message==='TABLE_BOOKED'?'Für diesen Zeitraum ist der Tisch bereits reserviert.':'Der Status konnte nicht geändert werden.');
           } finally {actions.querySelectorAll('button').forEach(control=>{control.disabled=false;});}
         };
         actions.append(button);
       }
       card.append(actions);
       return card;
     }):[el('p','Keine aktuellen Reservierungen.')]));
   } catch {list.textContent='Reservierungen konnten nicht geladen werden.';}
   finally {refresh.disabled=false;}
 }
 refresh.onclick=load;
 load();
 return panel;
}