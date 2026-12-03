import {settings} from './config.js';
const $=selector=>document.querySelector(selector);
function el(tag,text='',className=''){
 const node=document.createElement(tag);
 node.textContent=text;
 if(className)node.className=className;
 return node;
}
async function result(query){
 const {data,error}=await query;
 if(error)throw error;
 return data;
}
const alertText=message=>{$('#alert').textContent=message;};

const login=$('#meetme-login');
const content=$('#meetme-content');
const bucket='buehne-meetme';
const passKey='buehne-meetme-pass';
const expiryFormat=new Intl.DateTimeFormat('de-DE',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Berlin'});

function action(label,run){
 const button=el('button',label);
 button.type='button';
 button.onclick=async()=>{
   button.disabled=true;
   try{await run();}
   catch(error){
     alertText({
       QR_REQUIRED:'Bitte scanne den Tisch-QR-Code erneut und aktiviere MeetMe.',
       CONTEST_CLOSED:'Der Wettbewerb ist geschlossen.',
       INVALID_RECOVERY:'Der Wiederherstellungscode ist ungültig oder wurde bereits benutzt.',
       PROFILE_EXISTS:'Auf diesem Gerät ist bereits ein Profil eingerichtet.',
       '23505':'Du hast in diesem Wettbewerb bereits abgestimmt.'
     }[error.message] || { '23505':'Du hast in diesem Wettbewerb bereits abgestimmt.' }[error.code] || 'Aktion fehlgeschlagen. Bitte versuche es erneut.');
   }finally{button.disabled=false;}
 };
 return button;
}

function section(title){
 const panel=el('section','','panel');
 panel.append(el('h2',title));
 return panel;
}

let challengeScript;
async function captcha(){
 if(!settings.turnstileSiteKey) return undefined;
 challengeScript ||= new Promise((resolve,reject)=>{
   const script=el('script');
   script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
   script.onload=resolve;
   script.onerror=()=>{challengeScript=null;script.remove();reject(new Error('CAPTCHA'));};
   document.head.append(script);
 });
 await challengeScript;
 return new Promise((resolve,reject)=>{
   const slot=$('#meetme-challenge');
   const mount=el('div');
   slot.replaceChildren(mount);
   window.turnstile.ready(()=>{
     const key=window.turnstile.render(mount,{
       sitekey:settings.turnstileSiteKey,
       callback:token=>{window.turnstile.remove(key);resolve(token);},
       'error-callback':()=>{window.turnstile.remove(key);reject(new Error('CAPTCHA'));}
     });
   });
 });
}

async function start(){
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.1/+esm');
 const client=createClient(settings.url,settings.publishableKey,{auth:{storageKey:'buehne-meetme-account',flowType:'pkce'}});
 const storage=client.storage.from(bucket);
 const rpc=(name,args)=>result(client.rpc(name,args));
 let {session}=await result(client.auth.getSession());
 const pass=()=>localStorage.getItem(passKey);
 if(!session){
   login.hidden=false;
   login.onsubmit=async event=>{
     event.preventDefault();
     const button=$('button',login);
     button.disabled=true;
     try{
       const captchaToken=await captcha();
       ({session}=await result(client.auth.signInAnonymously({options:{captchaToken}})));
       if(!session) throw new Error('SESSION_REQUIRED');
       login.hidden=true;
       alertText('');
       await render();
     }catch{
       login.hidden=false;
       alertText('MeetMe konnte nicht geöffnet werden. Bitte versuche es erneut.');
     }finally{button.disabled=false;}
   };
   return;
 }

 let drawing=0;
 async function render(){
   const current=++drawing;
   const data=await rpc('meetme_state');
   if(current!==drawing) return;
   const profile=section('Mein Profil');
   const name=el('input');
   name.type='text';
   name.maxLength=30;
   name.value=data.nickname || '';
   const label=el('label','Anzeigename');
   label.append(name);
   profile.append(label,action('Speichern',async()=>{
     const nickname=name.value.trim();
     if(nickname.length<2){alertText('Bitte gib einen Anzeigenamen mit mindestens zwei Zeichen ein.');return;}
     await rpc('meetme_set_profile',{p_name:nickname});
     alertText('Profil gespeichert.');
     await render();
   }),el('p',data.points+' Punkte'));
   profile.append(el('p','Je 10 Punkte verfallen 30 Tage nach der Freigabe des Selfies.'));
   if(data.nickname){
     const recovery=el('details');
     recovery.append(el('summary','Wiederherstellungscode'));
     recovery.append(el('p','Speichere den Code an einem sicheren Ort. Wer ihn hat, kann dein Profil übernehmen. Ein neuer Code ersetzt den bisherigen.'));
     const codeField=el('input');
     codeField.readOnly=true;
     codeField.hidden=true;
     const codeLabel=el('label','Dein einmaliger Code');
     codeLabel.hidden=true;
     codeLabel.append(codeField);
     recovery.append(action('Neuen Code erstellen',async()=>{
       codeField.value=await rpc('meetme_recovery_code');
       codeLabel.hidden=false;
       codeField.hidden=false;
       codeField.focus();
       codeField.select();
     }),codeLabel);
     profile.append(recovery);
   }else{
     const recovery=el('details');
     recovery.append(el('summary','Vorhandenes Profil wiederherstellen'));
     const input=el('input');
     input.autocomplete='off';
     input.spellcheck=false;
     input.maxLength=50;
     const label=el('label','Wiederherstellungscode');
     label.append(input);
     recovery.append(label,action('Profil wiederherstellen',async()=>{
       await rpc('meetme_recover',{p_code:input.value.replace(/\s/g,'').toLowerCase()});
       alertText('Profil wiederhergestellt. Erstelle einen neuen Code für später.');
       await render();
     }));
     profile.append(recovery);
   }
   const presence=section('Wer ist da?');
   if(data.visible){
     presence.append(el('p','Du bist sichtbar. Andere sehen deinen Anzeigenamen und deinen Bereich.'));
     const list=el('ul');
     for(const person of data.people) list.append(el('li',person.name+' · '+person.room));
     presence.append(data.people.length?list:el('p','Gerade sind keine weiteren Gäste sichtbar.'));
     presence.append(action('Unsichtbar werden',async()=>{
       await rpc('meetme_hide');
       localStorage.removeItem(passKey);
       await render();
     }),action('Liste aktualisieren',render));
   }else if(pass() && data.nickname){
     presence.append(action('Sichtbar werden',async()=>{
       try{await rpc('meetme_join',{p_token:pass()});}
       catch(error){if(error.message==='QR_REQUIRED')localStorage.removeItem(passKey);throw error;}
       localStorage.removeItem(passKey);
       alertText('');
       await render();
     }));
   }else{
     presence.append(el('p',pass()?'Speichere zuerst deinen Anzeigenamen.':'Scanne den QR-Code am Tisch, um dich sichtbar zu machen.'));
   }

   const contest=section('Selfie-Wettbewerb');
   const archive=section('Letzter Wettbewerb');
   if(data.last_winner){
     const winner=data.last_winner;
     archive.append(el('p',winner.name+' gewinnt einen 20 €-Gutschein.'));
     if(winner.own) archive.append(el('p',winner.issued?'Dein Gutschein wurde als ausgegeben markiert.':'Melde dich beim Service, um deinen Gutschein abzuholen.'));
   }
   content.replaceChildren(profile,presence,contest,...(data.last_winner?[archive]:[]));
   if(!data.contest){contest.append(el('p','Aktuell läuft kein Wettbewerb.'));return;}
   const running=Date.parse(data.contest.ends_at)>Date.now();
   contest.append(el('p','20 € Gutschein · Abstimmung bis '+expiryFormat.format(new Date(data.contest.ends_at))));
   if(data.nickname && running){
     const photo=el('input');
     photo.type='file';
     photo.accept='image/jpeg,image/png,image/webp';
     photo.setAttribute('capture','user');
     const field=el('label','Selfie auswählen');
     field.append(photo);
     contest.append(field,action('Selfie einreichen',async()=>{
       const file=photo.files[0];
       if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>5242880){
         alertText('Bitte wähle ein JPG-, PNG- oder WebP-Bild bis 5 MB.');
         return;
       }
       const bitmap=await createImageBitmap(file);
       const canvas=el('canvas');
       const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
       canvas.width=Math.max(1,Math.round(bitmap.width*scale));
       canvas.height=Math.max(1,Math.round(bitmap.height*scale));
       canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
       bitmap.close();
       const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
       if(!image) throw new Error('IMAGE_FAILED');
       const path=session.user.id+'/'+crypto.randomUUID()+'.jpg';
       await result(storage.upload(path,image,{contentType:'image/jpeg'}));
       await rpc('meetme_submit',{p_path:path});
       alertText('Selfie eingereicht. Nach Freigabe erhältst du 10 Punkte.');
       await render();
     }));
   }
   const gallery=el('div','','home-grid');
   contest.append(gallery);
   for(const photo of data.photos){
     const card=el('article','','card');
     card.append(el('h3',photo.name),el('p',{approved:'Freigegeben',pending:'Wartet auf Freigabe',rejected:'Abgelehnt'}[photo.status]));
     if(photo.status!=='rejected'){
       const image=el('img');
       image.alt='Selfie von '+photo.name;
       image.loading='lazy';
       storage.createSignedUrl(photo.path,120).then(({data})=>{
         if(data && card.isConnected){image.src=data.signedUrl;card.prepend(image);}
       }).catch(()=>{});
     }
     if(running && data.nickname && !photo.own && photo.status==='approved' && !data.voted){
       card.append(action('Abstimmen',async()=>{
         await rpc('meetme_vote',{p_photo:photo.id});
         alertText('Deine Stimme wurde gespeichert.');
         await render();
       }));
     }
     if(data.voted===photo.id) card.append(el('p','Deine Stimme'));
     gallery.append(card);
   }
 }

 try{await render();}
 catch(error){
   if(error.message!=='ACCOUNT_REQUIRED') throw error;
   content.replaceChildren(el('p','Dieses Profil wurde auf ein anderes Gerät übertragen.'));
 }
}
start().catch(()=>alertText('MeetMe ist derzeit nicht verfügbar.'));
