import { $, db, result } from './shared.js';
if (db) {
 const field = document.body.dataset.content;
 try {
   const data = await result(db.from('venue_content').select(field).eq('id',1).single());
   if (data[field]) $('#legal').textContent = data[field];
 } catch {}
}