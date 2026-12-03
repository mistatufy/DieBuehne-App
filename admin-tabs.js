const container=document.getElementById('editors');
const tabs=document.getElementById('admin-tabs');
const qr=document.getElementById('admin-qr-panel');
const meetme=document.getElementById('meetme-admin-panel');

const views=[
 {id:'reservations',label:'Reservierungen',title:'Tischreservierungen'},
 {id:'menu',label:'Speisekarte',title:'Speise- und Getränkekarte'},
 {id:'offers',label:'Tagesangebote',title:'Tagesangebote'},
 {id:'events',label:'Veranstaltungen',title:'Veranstaltungen'},
 {id:'meetme',label:'MeetMe',panel:meetme},
 {id:'qr',label:'Tisch-QR',panel:qr},
 {id:'settings',label:'Infos & Recht',title:'Öffnungszeiten, Meldungen und Rechtstexte'},
 {id:'gallery',label:'Hall Of Fame',title:'Hall Of Fame'},
 {id:'other',label:'Weitere'}
];
const knownTitles=new Map(views.filter(view=>view.title).map(view=>[view.title,view.id]));
let selected=views.some(view=>view.id===location.hash.slice(1)) ? location.hash.slice(1) : 'reservations';

for(const view of views){
 const button=document.createElement('button');
 button.type='button';
 button.id='admin-tab-'+view.id;
 button.textContent=view.label;
 button.setAttribute('role','tab');
 button.setAttribute('aria-controls','admin-view-'+view.id);
 view.button=button;
 const panel=document.createElement('div');
 panel.id='admin-view-'+view.id;
 panel.setAttribute('role','tabpanel');
 panel.setAttribute('aria-labelledby',button.id);
 panel.hidden=true;
 view.wrapper=panel;
 tabs.append(button);
 if(view.panel){
   view.panel.before(panel);
   panel.append(view.panel);
   if(view.panel===qr) qr.hidden=false;
 }else{
   container.before(panel);
 }
 button.addEventListener('click',()=>select(view.id));
}

function syncEditors(){
 for(const section of container.children){
   const title=section.querySelector('h2')?.textContent.trim();
   const id=knownTitles.get(title)||'other';
   section.dataset.adminView=id;
 }
 show();
}
function show(){
 for(const view of views){
   const sections=[...container.children].filter(section=>section.dataset.adminView===view.id);
   view.button.hidden=view.id==='other' && !sections.length;
   const active=view.id===selected;
   view.button.tabIndex=active?0:-1;
   view.button.setAttribute('aria-selected',String(active));
   view.wrapper.hidden=!active || (!view.panel && sections.length>0);
   if(!view.panel){
     if(active && sections.length===0) view.wrapper.textContent='Noch keine Einträge.';
     else view.wrapper.replaceChildren();
   }
   const controlled=sections.map((section,index)=>{
     section.id='admin-section-'+view.id+'-'+index;
     section.hidden=!active;
     section.setAttribute('role','tabpanel');
     section.setAttribute('aria-labelledby',view.button.id);
     return section.id;
   });
   view.button.setAttribute('aria-controls',controlled.join(' ') || view.wrapper.id);
 }
 if(selected==='meetme') meetme.open=true;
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
 const key=event.key;
 let next;
 if(key==='ArrowRight') next=(index+1)%buttons.length;
 else if(key==='ArrowLeft') next=(index+buttons.length-1)%buttons.length;
 else if(key==='Home') next=0;
 else if(key==='End') next=buttons.length-1;
 else return;
 event.preventDefault();
 buttons[next].click();
 buttons[next].focus();
});
new MutationObserver(syncEditors).observe(container,{childList:true});
syncEditors();
