const container=document.getElementById('editors');
const tabs=document.getElementById('admin-tabs');
const qr=document.getElementById('admin-qr-panel');
const meetme=document.getElementById('meetme-admin-panel');
const heading=document.getElementById('admin-view-title');
const description=document.getElementById('admin-view-description');
const settingsTitle='Öffnungszeiten, Meldungen und Rechtstexte';

const views=[
 {id:'reservations',label:'Reservierungen',title:'Tischreservierungen',help:'Hier findest du Tischreservierungen und bearbeitest offene Anfragen.'},
 {id:'menu',label:'Speisekarte',title:'Speise- und Getränkekarte',help:'Lege Speisen und Getränke an. Preis, Verfügbarkeit und Foto bearbeitest du beim jeweiligen Eintrag.'},
 {id:'offers',label:'Tagesangebote',title:'Tagesangebote',help:'Lege ein Angebot mit Datum und Uhrzeit an. Gäste sehen es am entsprechenden Tag.'},
 {id:'events',label:'Veranstaltungen',title:'Veranstaltungen',help:'Lege Veranstaltungen mit Datum, Uhrzeit und Foto an und veröffentliche sie im Gästekalender.'},
 {id:'selfies',label:'Selfies',meetme:'reviews',help:'Prüfe eingereichte Fotos. Mit der Freigabe erscheint das Selfie im Wettbewerb und der Gast erhält 10 Punkte.'},
 {id:'contest',label:'Wettbewerb',meetme:'contest',help:'Starte einen Monats- oder Wochenwettbewerb. Nach dem Ende wertest du die Stimmen aus und vermerkst die Gutscheinausgabe.'},
 {id:'rooms',label:'Räume',meetme:'rooms',help:'Ordne jeden Tisch einem Bereich zu. Sichtbare MeetMe-Gäste werden mit diesem Bereich angezeigt.'},
 {id:'qr',label:'Tisch-QR',panel:qr,help:'Erstelle einen QR-Code für einen Tisch. Ein neuer Code ersetzt den bisherigen Code dieses Tisches.'},
 {id:'hours',label:'Öffnungszeiten',fields:['hours','hours_week'],help:'Pflege die Öffnungszeiten für die Startseite der Gäste.'},
 {id:'news',label:'Hinweise',fields:['news','promotion','events_text'],help:'Bearbeite die Texte zu Neuigkeiten, Aktionen und Veranstaltungshinweisen.'},
 {id:'legal',label:'Rechtstexte',fields:['imprint','privacy'],help:'Bearbeite die Texte für Impressum und Datenschutz.'},
 {id:'gallery',label:'Hall Of Fame',title:'Hall Of Fame',optional:true,help:'Verwalte die Fotos für die Hall Of Fame.'},
 {id:'other',label:'Weitere',optional:true,help:'Hier findest du zusätzliche Verwaltungsfunktionen.'}
];
const knownTitles=new Map(views.filter(view=>view.title).map(view=>[view.title,view.id]));
const selectedFromHash=location.hash.slice(1);
let selected=selectedFromHash==='meetme'?'selfies':selectedFromHash==='settings'?'hours':selectedFromHash;
if(!views.some(view=>view.id===selected))selected='reservations';

for(const view of views){
 const button=document.createElement('button');
 button.type='button';
 button.id='admin-tab-'+view.id;
 button.textContent=view.label;
 button.setAttribute('role','tab');
 button.addEventListener('click',()=>select(view.id));
 view.button=button;
 tabs.append(button);
}

function show(){
 const current=views.find(view=>view.id===selected);
 const editors=[...container.children];
 const contentByView=new Map();
 for(const [index,section] of editors.entries()){
   const title=section.querySelector('h2');
   const isSettings=title?.textContent.trim()===settingsTitle || section.dataset.settingsEditor==='true';
   if(isSettings){
     section.dataset.settingsEditor='true';
     if(title)title.hidden=true;
     for(const label of section.querySelectorAll('form label')){
       const name=label.querySelector('[name]')?.name;
       if(name)label.hidden=!current.fields?.includes(name);
     }
   }
   const id=isSettings?(current.fields?current.id:'settings'):knownTitles.get(title?.textContent.trim())||'other';
   section.dataset.adminView=id;
   section.id='admin-editor-'+index;
   section.hidden=id!==selected;
   const targets=contentByView.get(id) || [];
   targets.push(section.id);
   contentByView.set(id,targets);
 }
 qr.hidden=selected!=='qr';
 meetme.hidden=!current.meetme;
 if(current.meetme){
   meetme.dataset.view=current.meetme;
   meetme.open=true;
 }else{
   meetme.open=false;
   delete meetme.dataset.view;
 }
 heading.textContent=current.label;
 description.textContent=current.help;
 const fallback=document.getElementById('admin-empty');
 fallback.hidden=Boolean(current.panel || current.meetme || contentByView.has(current.id));
 fallback.textContent='Dieser Bereich wird geladen oder ist noch nicht verfügbar.';
 for(const view of views){
   const active=view===current;
   const controlled=view.meetme?meetme.id:view.panel?.id || contentByView.get(view.id)?.join(' ') || fallback.id;
   view.button.hidden=Boolean(view.optional && !contentByView.has(view.id) && !active);
   view.button.tabIndex=active?0:-1;
   view.button.setAttribute('aria-selected',String(active));
   view.button.setAttribute('aria-controls',controlled);
 }
 document.getElementById('admin-view').setAttribute('aria-labelledby',current.button.id);
}

function select(id){
 selected=id;
 history.replaceState(null,'','#'+id);
 show();
}
tabs.addEventListener('keydown',event=>{
 const buttons=views.map(view=>view.button).filter(button=>!button.hidden);
 const index=buttons.indexOf(event.target);
 if(index<0) return;
 let next;
 switch(event.key){
   case 'ArrowRight':next=(index+1)%buttons.length;break;
   case 'ArrowLeft':next=(index+buttons.length-1)%buttons.length;break;
   case 'Home':next=0;break;
   case 'End':next=buttons.length-1;break;
   default:return;
 }
 event.preventDefault();
 buttons[next].click();
 buttons[next].focus();
});
new MutationObserver(show).observe(container,{childList:true,subtree:true});
show();
