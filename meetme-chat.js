import {settings} from './config.js';

const get=id=>document.getElementById(id);
const status=get('chat-status');
const profileLink=get('chat-profile-link');
const log=get('chat-log');
const form=get('chat-form');
const message=get('chat-message');
const send=get('chat-send');
const berlinTime=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
const messages={
 CHAT_PROFILE_REQUIRED:'Öffne MeetMe und speichere einen Anzeigenamen, um mitzuschreiben.',
 CHAT_QR_REQUIRED:'Scanne den QR-Code am Tisch und öffne danach den Bar-Chat erneut.',
 CHAT_TOO_FAST:'Bitte warte ein paar Sekunden zwischen deinen Nachrichten.',
 CHAT_MESSAGE_INVALID:'Die Nachricht muss zwischen 1 und 300 Zeichen lang sein.'
};
let guest, meetme, account, pending, lastView;
let busy=false, entered=false;

async function result(request){
 const {data,error}=await request;
 if(error)throw error;
 return data;
}
function setAccess(allowed){
 entered=allowed;
 log.hidden=!allowed;
 form.hidden=!allowed;
 if(!allowed){
   log.replaceChildren();
   lastView=null;
 }
}
function showError(error){
 if(error.message==='CHAT_QR_REQUIRED'||error.message==='CHAT_PROFILE_REQUIRED')setAccess(false);
 profileLink.hidden=error.message!=='CHAT_PROFILE_REQUIRED';
 status.textContent=messages[error.message] || 'Der Chat konnte nicht geladen werden. Die Verbindung wird erneut geprüft.';
}
function render(rows){
 const key=rows.map(row=>row.nonce+row.sent_at).join(',');
 if(key===lastView)return;
 const follow=log.scrollHeight-log.scrollTop-log.clientHeight<45;
 log.replaceChildren(...rows.map(row=>{
   const entry=document.createElement('li');
   entry.dataset.own=String(row.own);
   const name=document.createElement('strong');
   name.textContent=row.nickname;
   const time=document.createElement('time');
   time.dateTime=row.sent_at;
   time.textContent=berlinTime.format(new Date(row.sent_at));
   const text=document.createElement('p');
   text.textContent=row.body;
   entry.append(name,time,text);
   return entry;
 }));
 lastView=key;
 if(follow)log.scrollTop=log.scrollHeight;
}
async function sync(text){
 if(busy)return;
 busy=true;
 send.disabled=true;
 try{
   const {session}=await result(meetme.auth.getSession());
   if(!session)throw new Error('CHAT_PROFILE_REQUIRED');
   if(account!==session.user.id){
     account=session.user.id;
     pending=null;
     setAccess(false);
   }
   let rows;
   if(text!==undefined){
     if(!entered)return;
     if(!pending || pending.text!==text)pending={text,nonce:crypto.randomUUID()};
     rows=await result(meetme.rpc('meetme_chat',{p_message:pending.text,p_nonce:pending.nonce}));
     pending=null;
     if(message.value.trim()===text)message.value='';
   }else{
     try{
       rows=await result(meetme.rpc('meetme_chat'));
     }catch(error){
       if(error.message!=='CHAT_QR_REQUIRED')throw error;
       const {session:tableSession}=await result(guest.auth.getSession());
       if(!tableSession)throw error;
       const token=await result(guest.rpc('meetme_chat_ticket',{p_profile:account}));
       await result(meetme.rpc('meetme_chat_enter',{p_token:token}));
       rows=await result(meetme.rpc('meetme_chat'));
     }
   }
   setAccess(true);
   profileLink.hidden=true;
   render(rows);
   status.textContent=rows.length?'':'Noch keine Nachrichten.';
 }catch(error){
   showError(error);
 }finally{
   busy=false;
   send.disabled=false;
 }
}

form.addEventListener('submit',event=>{
 event.preventDefault();
 const text=message.value.trim();
 if(text)sync(text);
});
try{
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.1/+esm');
 guest=createClient(settings.url,settings.publishableKey,{auth:{storageKey:'buehne-guest',detectSessionInUrl:false}});
 meetme=createClient(settings.url,settings.publishableKey,
   {auth:{storageKey:'buehne-meetme-account',flowType:'pkce',detectSessionInUrl:false}});
 await sync();
 window.setInterval(()=>{if(!document.hidden)sync();},5000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
}catch(error){
 showError(error);
}
