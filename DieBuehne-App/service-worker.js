const cacheName = 'die-buehne-guest-v1.0.0';
const shell = ['./','./index.html','./offline.html','./impressum.html','./datenschutz.html','./style.css','./guest.js','./shared.js','./legal.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable.png',...['de','en','hu','cs'].map(lang=>'./locales/'+lang+'.json')];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys()) if(key.startsWith('die-buehne-guest-')&&key!==cacheName) await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||!url.href.startsWith(self.registration.scope)) return;
 if(event.request.mode==='navigate'){
   event.respondWith(fetch(event.request).catch(()=>caches.match('./offline.html')));
   return;
 }
 if(url.pathname.endsWith('/config.js')) {
   event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>new Response('export const settings = {};',{headers:{'Content-Type':'text/javascript'}})));
   return;
 }
 if(shell.some(path=>new URL(path,self.registration.scope).href===url.href)){
   event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));
 }
});
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data?.json()||{};}catch{}
 event.waitUntil(self.registration.showNotification(data.title||'DIE BÜHNE · Service',{
   body:data.body||'Eine neue Anfrage wartet.',icon:'./icons/icon-192.png',
   tag:data.tag||'buehne-service',vibrate:[150,75,150],renotify:true
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
   const url=new URL('./staff.html',self.registration.scope).href;
   const existing=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).find(client=>client.url===url);
   if(existing) await existing.focus();
   else await self.clients.openWindow(url);
 })());
});