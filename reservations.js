import { $, db, result } from './shared.js';
const form = $('#reservation');
const status = $('#reservation-status');
const send = $('button[type=submit]',form);
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
form.elements.day.min=today;
form.elements.day.value=today;
if (db) send.disabled=false;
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
    await result(db.rpc('request_table_reservation',{p_id:requestId,...payload}));
    status.textContent='Deine Anfrage wurde gesendet. Das Team meldet sich per E-Mail. Die Reservierung ist bis zur Rückmeldung offen.';
    form.reset();
    form.elements.day.value=today;
  } catch(error) {
    const messages={INVALID_DATE:'Bitte wähle einen Termin in den nächsten 90 Tagen.',INVALID_EMAIL:'Bitte prüfe deine E-Mail-Adresse.',TOO_MANY_REQUESTS:'Bitte versuche es später erneut.'};
    status.textContent=messages[error.message] || 'Die Anfrage konnte nicht gesendet werden. Bitte versuche es erneut.';
  } finally {send.disabled=false;}
};