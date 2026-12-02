import { eventEditor } from './events-admin.js';
import { reservationEditor } from './reservations-admin.js';
import { $, db, el, result, protectedPage, alertText, image } from './shared.js';
const menuPhotosBucket = 'buehne-menu-images';
const photoExtensions = new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);
const photoLimit = 5 * 1024 * 1024;
const definitions = [
 {table:'venue_content', key:'id', title:'Öffnungszeiten, Meldungen und Rechtstexte',fields:[
 ['hours','Öffnungszeiten (Text)'],['hours_week','Wochenplan (JSON, siehe README)','json'],['news','Neuigkeiten'],['promotion','Aktion'],['events_text','Veranstaltungen (Text)'],['imprint','Impressum','long'],['privacy','Datenschutzhinweise','long']]},
 {table:'menu_items', key:'id', title:'Speise- und Getränkekarte',fields:[
 ['name','Name','required'],['category','Kategorie','required'],['price_cents','Preis in Euro','money'],['description','Beschreibung','long'],['allergens','Allergene'],['additives','Zusatzstoffe'],['options','Extras'],['image_url','Foto auswählen (JPG, PNG, WebP · bis 5 MB)','photo'],['available','Verfügbar','bool']]},
 {table:'daily_offers', key:'offer_date', title:'Tagesangebote',fields:[
 ['offer_date','Datum','date'],['name','Name','required'],['price_cents','Preis in Euro','money'],['side','Beilage'],['description','Beschreibung','long'],['drink','Getränk'],['image_url','Foto-URL (HTTPS)','url'],['starts','Von','time'],['ends','Bis','time']]}
];
const defaults={id:1,available:true,price_cents:1290,starts:'14:00',ends:'20:00',hours_week:{}};
function editor(config, record, reload) {
 const form=el('form','','card');
 if(record?.name) form.append(el('h3',record.name));
 for(const [key,label,type] of config.fields){
   const wrapper=el('label',label);
   const input=el(type==='long'||type==='json'?'textarea':'input');
   input.name=key;
   if(input.tagName==='INPUT') input.type={bool:'checkbox',money:'number',time:'time',date:'date',url:'url',photo:'file'}[type]||'text';
   if(type==='money'){input.min='0';input.max='10000';input.step='.01';}
   input.required=['money','date','time','required','json'].includes(type);
   if(record && config.key===key) input.readOnly=true;
   const value=record?.[key]??defaults[key]??'';
   if(type==='photo'){
     input.accept=[...photoExtensions.keys()].join(',');
     image(value,wrapper);
   }
   else if(type==='bool') input.checked=value;
   else input.value=type==='money'?(value/100).toFixed(2):type==='json'?JSON.stringify(value):type==='time'?value.slice(0,5):value;
   wrapper.append(input);
   form.append(wrapper);
 }
 const save=el('button','Speichern','primary');
 form.append(save);
 form.onsubmit=async event=>{
   event.preventDefault();
   save.disabled=true;
   const photo=form.elements.namedItem('image_url');
   const file=photo?.files?.[0];
   let uploadedPath;
   let saved=false;
   try {
     const extension=photoExtensions.get(file?.type);
     if(file && (!extension || file.size===0 || file.size>photoLimit)){
       alertText('Bitte wähle ein JPG-, PNG- oder WebP-Bild bis 5 MB.');
       return;
     }
     const row=Object.fromEntries(config.fields.filter(([,,type])=>type!=='photo').map(([key,,type])=>{
       const input=form.elements[key];
       let value=input.value.trim();
       if(type==='bool') value=input.checked;
       if(type==='money') value=Math.round(Number(value)*100);
       if(type==='json') {
         value=JSON.parse(value);
         if(!value || Array.isArray(value) || typeof value!=='object' ||
           !Object.entries(value).every(([day,ranges])=>['mon','tue','wed','thu','fri','sat','sun'].includes(day) &&
             Array.isArray(ranges) && ranges.every(range=>Array.isArray(range) && range.length===2 &&
             range.every(hour=>/^([01][0-9]|2[0-4]):[0-5][0-9]$/.test(hour) && hour<='24:00') && range[0]<range[1]))) throw new Error();
       }
       if(type==='url') { if(value && new URL(value).protocol!=='https:') throw new Error(); value ||= null; }
       return [key,value];
     }));
     if(file){
       const storage=db.storage.from(menuPhotosBucket);
       const path=crypto.randomUUID()+'.'+extension;
       await result(storage.upload(path,file,{contentType:file.type}));
       uploadedPath=path;
       row.image_url=storage.getPublicUrl(path).data.publicUrl;
     }
     if(config.table==='venue_content') row.id=1;
     const operation=record?db.from(config.table).update(row).eq(config.key,record[config.key]):db.from(config.table).insert(row);
     await result(operation.select(config.key).single());
     saved=true;
     alertText('Gespeichert.');
     await reload();
   }catch{
     if(uploadedPath && !saved) await db.storage.from(menuPhotosBucket).remove([uploadedPath]).catch(()=>{});
     alertText(saved?'Gespeichert. Die Liste konnte nicht aktualisiert werden.':'Speichern fehlgeschlagen. Eingaben und Verbindung prüfen.');
   }
   finally{save.disabled=false;}
 };
 if(record && config.table!=='venue_content'){
   const remove=el('button','Löschen');
   remove.type='button';
   remove.onclick=async()=>{
     if(!confirm('Diesen Eintrag löschen?'))return;
     remove.disabled=true;
     try{await result(db.from(config.table).delete().eq(config.key,record[config.key]).select(config.key).single());alertText('Gelöscht.');await reload();}
     catch{alertText('Löschen fehlgeschlagen.');}
     finally{remove.disabled=false;}
   };
   form.append(remove);
 }
 return form;
}
async function open(){
 const root=$('#editors');
 root.replaceChildren(reservationEditor(),eventEditor());
 for(const config of definitions){
   const section=el('section','','panel');
   const title=el('h2',config.title);
   const content=el('div');
   section.append(title,content);
   root.append(section);
   async function load(){
     const rows=await result(db.from(config.table).select().order(config.key));
     const known=rows.map(record=>editor(config,record,load));
     if(config.table!=='venue_content'){
       const add=el('details');
       add.append(el('summary','Neuer Eintrag'),editor(config,null,load));
       known.unshift(add);
     }
     content.replaceChildren(...known);
   }
   try{await load();}catch{content.textContent='Einträge konnten nicht geladen werden.';}
 }
}
$('#qr').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget, button=$('button',form);
 button.disabled=true;
 try {
   const {default:qr}=await import('https://cdn.jsdelivr.net/npm/qr-creator@1.0.0/dist/qr-creator.es6.min.js');
   const table=Number(form.elements.table.value);
   const code=await result(db.rpc('table_codes',{p_table:table}));
   const link=new URL('./',location.href);
   link.searchParams.set('table',table);
   link.hash='code='+code;
   const canvas=el('canvas');
   const symbol=el('canvas');
   qr.render({text:link.href, size:288, radius:0, ecLevel:'M', fill:'#000', background:'#fff'},symbol);
   canvas.width=symbol.width+64;
   canvas.height=symbol.height+64;
   const context=canvas.getContext('2d');
   context.fillStyle='#fff';
   context.fillRect(0,0,canvas.width,canvas.height);
   context.drawImage(symbol,32,32);
   const save=el('a','PNG herunterladen','button');
   save.download='die-buehne-tisch-'+table+'.png';save.href=canvas.toDataURL();
   const print=el('button','Drucken');
   print.onclick=()=>window.print();
   $('#qr-image').replaceChildren(canvas,el('p','DIE BÜHNE · Tisch '+table));
   $('#qr-link').replaceChildren(save,print);
   form.elements.confirm.checked=false;
   alertText('QR-Code erstellt. Bitte jetzt speichern oder drucken.');
 }catch{alertText('Der QR-Code konnte nicht angezeigt werden. Bitte erneut erstellen.');}
 finally{button.disabled=false;}
};
protectedPage('is_admin',open,()=>{$('#editors').replaceChildren();$('#qr-image').replaceChildren();$('#qr-link').replaceChildren();});
