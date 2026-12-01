import { settings } from './config.js';

const page = document.body.dataset.page || 'guest';
export const $ = (selector, root = document) => root.querySelector(selector);
export const sw = 'serviceWorker' in navigator ? navigator.serviceWorker.register('./service-worker.js').catch(() => null) : Promise.resolve(null);
export const kinds = ['service','bill','order_help','clean','help','other'];
export const activeStatuses = ['sent','seen','accepted'];
export const labels = {service:'Kellner rufen',bill:'Rechnung bitte',order_help:'Noch etwas bestellen',clean:'Tisch reinigen',help:'Hilfe benötigt',other:'Sonstiges',sent:'Gesendet',seen:'Service informiert',accepted:'Service unterwegs',done:'Erledigt',cancelled:'Zurückgezogen'};
export const db = settings.url && settings.publishableKey
 ? await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.1/+esm').then(({createClient}) =>
    createClient(settings.url, settings.publishableKey, {auth:{storageKey:'buehne-' + (page === 'guest' ? 'guest' : 'staff')}})).catch(() => null)
 : null;
export function el(tag, value = '', className = '') {
 const node = document.createElement(tag);
 node.textContent = value;
 if (className) node.className = className;
 return node;
}
export function alertText(value) { const status = $('#alert'); if (status) status.textContent = value; }
export async function result(query) {
 const {data,error} = await query;
 if (error) throw error;
 return data;
}
export function watch(name, refresh, setOnline = () => {}) {
 const channel = db.channel(name).on('postgres_changes',{event:'*',schema:'public',table:'service_requests'},refresh);
 channel.subscribe(status => {
   setOnline(status === 'SUBSCRIBED');
   if (status === 'SUBSCRIBED') refresh();
 });
 const interval = setInterval(refresh, 12000);
 function refreshOnFocus() { if (!document.hidden) refresh(); }
 document.addEventListener('visibilitychange',refreshOnFocus);
 return () => {
   clearInterval(interval);
   document.removeEventListener('visibilitychange',refreshOnFocus);
   db.removeChannel(channel);
 };
}
export async function protectedPage(role, open, close = () => {}) {
 const form = $('#login');
 const secure = $('#secure');
 if (!db) {
   alertText('Der Server ist derzeit nicht eingerichtet oder nicht erreichbar.');
   form.hidden = true;
   return;
 }
 async function authenticate(session) {
   if (!session) return;
   if (!await result(db.rpc(role))) {
     await db.auth.signOut();
     alertText('Dieses Konto hat keinen Zugriff.');
     return;
   }
   await open(session.user);
   form.hidden = true;
   secure.hidden = false;
 }
 form.addEventListener('submit',async event => {
   event.preventDefault();
   const button = $('button',form);
   const fields = new FormData(form);
   button.disabled = true;
   alertText('');
   try {
     const {session} = await result(db.auth.signInWithPassword({email:fields.get('email'),password:fields.get('password')}));
     await authenticate(session);
   } catch { alertText('Anmeldung fehlgeschlagen. Bitte Zugangsdaten und Verbindung prüfen.'); }
   finally { button.disabled = false; form.elements.password.value = ''; }
 });
 $('#logout').addEventListener('click',async () => {
   const logout = $("#logout"); logout.disabled = true; await close(); logout.disabled = false;
   secure.hidden = true;
   form.hidden = false;
   try { await result(db.auth.signOut({scope:'local'})); alertText('Abgemeldet.'); }
   catch { alertText('Abmeldung fehlgeschlagen. Bitte erneut versuchen.'); }
 });
 try { await authenticate((await result(db.auth.getSession())).session); }
 catch { alertText('Zugriff konnte nicht geprüft werden.'); }
}
export function image(url, parent) {
 if (!url) return;
 try {
   const source = new URL(url);
   if (source.protocol !== 'https:') return;
   const node = el('img');
   node.alt = '';
   node.loading = 'lazy';
   node.src = source.href;
   parent.append(node);
 } catch {}
}