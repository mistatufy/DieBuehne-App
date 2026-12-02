import {db,el,result} from './shared.js';
const bucket='buehne-event-images';

export function eventEditor(){
 const panel=el('section','','panel');
 panel.append(el('h2','Veranstaltungen'));
 const status=el('p');
 status.setAttribute('role','status');
 const list=el('div');
 panel.append(status,list);

 function editor(event){
   const form=el('form','','card');
   form.append(el('h3',event?.title || 'Neue Veranstaltung'));
   const fields=[
     ['title','Titel','text',event?.title || ''],
     ['event_day','Datum','date',event?.event_day || ''],
     ['event_time','Uhrzeit','time',event?.event_time.slice(0,5) || ''],
     ['description','Beschreibung','textarea',event?.description || ''],
     ['photo','Veranstaltungsbild (JPG, PNG, WebP · bis 5 MB)','file',''],
     ['published','Im Gästekalender veröffentlichen','checkbox','']
   ];
   for(const [name,label,type,value] of fields){
     const wrapper=el('label',label);
     const input=el(type==='textarea'?'textarea':'input');
     if(type!=='textarea')input.type=type;
     input.name=name;
     input.value=value;
     input.required=['title','event_day','event_time'].includes(name);
     if(event && ['event_day','event_time'].includes(name))input.readOnly=true;
     if(name==='title')input.maxLength=100;
     if(name==='description')input.maxLength=2000;
     if(name==='photo')input.accept='image/jpeg,image/png,image/webp';
     if(name==='published')input.checked=event?.published || false;
     wrapper.append(input);
     form.append(wrapper);
   }
   if(event?.image_path){
     const preview=el('img');
     preview.src=db.storage.from(bucket).getPublicUrl(event.image_path).data.publicUrl;
     preview.alt='';preview.loading='lazy';
     form.append(preview);
   }
   const save=el('button','Speichern','primary');
   form.append(save);
   form.onsubmit=async e=>{
     e.preventDefault();
     save.disabled=true;
     status.textContent='';
     const input=form.elements;
     const file=input.photo.files[0];
     let uploaded;
     try{
       const row={
         title:input.title.value.trim(),description:input.description.value.trim(),
         event_day:input.event_day.value,event_time:input.event_time.value,published:input.published.checked
       };
       if(file){
         const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
         if(!extension||file.size>5242880){
           status.textContent='Bitte wähle ein JPG-, PNG- oder WebP-Bild bis 5 MB.';
           return;
         }
         const path=crypto.randomUUID()+'.'+extension;
         await result(db.storage.from(bucket).upload(path,file,{contentType:file.type}));
         uploaded=path;
         row.image_path=path;
       }
       if(event)await result(db.from('buehne_events').update(row).eq('id',event.id).select('id').single());
       else await result(db.from('buehne_events').insert(row).select('id').single());
       uploaded=null;
       if(file&&event?.image_path) await db.storage.from(bucket).remove([event.image_path]);
       status.textContent='Veranstaltung gespeichert.';
       await load();
     }catch{
       if(uploaded) await db.storage.from(bucket).remove([uploaded]);
       status.textContent='Speichern fehlgeschlagen. Bitte versuche es erneut.';
     }finally{save.disabled=false;}
   };
   return form;
 }

 async function load(){
   try{
     const events=await result(db.from('buehne_events').select().order('event_day',{ascending:false}).order('event_time'));
     const newEvent=el('details');
     newEvent.append(el('summary','Neue Veranstaltung'),editor());
     const existing=events.map(event=>{
       const item=el('details');
       item.append(el('summary',event.event_day+' · '+event.title+' · '+(event.published?'Veröffentlicht':'Entwurf')),editor(event));
       return item;
     });
     list.replaceChildren(newEvent,...existing);
   }catch{list.textContent='Veranstaltungen konnten nicht geladen werden.';}
 }
 load();
 return panel;
}