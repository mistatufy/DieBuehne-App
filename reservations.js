import { $, db, result } from './shared.js';
const form = $('#reservation');
const status = $('#reservation-status');
const send = $('button[type=submit]',form);
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
form.elements.day.min=today;
form.elements.day.value=today;
const eventId=new URL(location.href).searchParams.get('event');
if(db && eventId){
  try{
    const event=await result(db.from('buehne_events').select('title,event_day,event_time').eq('id',eventId).eq('published',true).single());
    form.elements.day.value=event.event_day;
    form.elements.time.value=event.event_time.slice(0,5);
    form.elements.day.readOnly=true;
    form.elements.time.readOnly=true;
    $('#reservation-title').textContent='Reservierungsanfrage · '+event.title;
    send.disabled=false;
  }catch{status.textContent='Diese Veranstaltung ist derzeit nicht buchbar.';}
}else if(db){send.disabled=false;}
if (!db) {
  send.disabled=true;
  status.textContent='Reservierungsanfragen sind derzeit nicht verfügbar.';
}
for (const button of document.querySelectorAll('[data-reserve]')) {
  button.onclick=()=>{
    form.elements.table.value=button.dataset.reserve;
    form.elements.day.focus();
  };
}
let lastPayload, requestId;
form.onsubmit=async event=>{
  event.preventDefault();
  if(!db||send.disabled)return;
  const fields=form.elements;
  const payload={
    p_table:Number(fields.table.value),p_day:fields.day.value,p_time:fields.time.value,
    p_name:fields.guestName.value.trim(),p_email:fields.email.value.trim(),p_party:Number(fields.party.value)
  };
  const signature=JSON.stringify(payload);
  if(signature!==lastPayload) {requestId=crypto.randomUUID();lastPayload=signature;}
  send.disabled=true;
  status.textContent='Anfrage wird gesendet …';
  try {
    if(eventId){
      const {p_day,p_time,...contact}=payload;
      await result(db.rpc('request_event_reservation',{p_id:requestId,p_event:eventId,...contact}));
    }else{
      await result(db.rpc('request_table_reservation',{p_id:requestId,...payload}));
    }
    status.textContent='Deine Anfrage wurde gesendet. Das Team meldet sich per E-Mail. Die Reservierung ist bis zur Rückmeldung offen.';
    if(!eventId)form.reset();
    if(!eventId)form.elements.day.value=today;
  } catch(error) {
    const messages={EVENT_UNAVAILABLE:'Diese Veranstaltung ist nicht mehr buchbar.',INVALID_DATE:'Bitte wähle einen Termin in den nächsten 90 Tagen.',INVALID_EMAIL:'Bitte prüfe deine E-Mail-Adresse.',TOO_MANY_REQUESTS:'Bitte versuche es später erneut.'};
    status.textContent=messages[error.message] || 'Die Anfrage konnte nicht gesendet werden. Bitte versuche es erneut.';
  } finally {send.disabled=false;}
};