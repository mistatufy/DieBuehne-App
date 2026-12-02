import {db, el, result} from './shared.js';

const bucket = 'buehne-hall-of-fame';
const extensions = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};

async function loadPhotos() {
 const storage = db.storage.from(bucket);
 const photos = [];
 const limit = 100;
 for (let offset = 0; ; offset += limit) {
   const page = await result(storage.list('', {
     limit, offset, sortBy: {column: 'name', order: 'desc'}
   }));
   photos.push(...page.filter(photo => photo.id));
   if (page.length < limit) return photos;
 }
}

async function renderPhotos(list, removePhoto) {
 try {
   const photos = await loadPhotos();
   list.replaceChildren(...photos.map(photo => {
     const card = el('figure', '', 'panel card');
     const image = el('img');
     image.src = db.storage.from(bucket).getPublicUrl(photo.name).data.publicUrl;
     image.alt = 'Foto aus der Hall Of Fame';
     image.loading = 'lazy';
     const link = el('a');
     link.href = image.src;
     link.append(image);
     card.append(link);
     if (removePhoto) {
       const button = el('button', 'Foto löschen');
       button.type = 'button';
       button.onclick = () => removePhoto(photo.name, button);
       card.append(button);
     }
     return card;
   }));
   if (!photos.length) list.append(el('p', 'Noch keine Fotos.'));
 } catch {
   list.textContent = 'Fotos konnten nicht geladen werden.';
 }
}

export function hallOfFameEditor() {
 const panel = el('section', '', 'panel');
 const form = el('form');
 const label = el('label', 'Foto auswählen (JPG, PNG, WebP · bis 5 MB)');
 const input = el('input');
 input.type = 'file';
 input.accept = Object.keys(extensions).join(',');
 input.required = true;
 label.append(input);
 const submit = el('button', 'Foto veröffentlichen', 'primary');
 const status = el('p');
 status.setAttribute('role', 'status');
 const list = el('div', '', 'home-grid');
 form.append(label, submit);
 panel.append(el('h2', 'Hall Of Fame'), form, status, list);

 async function removePhoto(name, button) {
   if (!window.confirm('Dieses Foto aus der Hall Of Fame löschen?')) return;
   button.disabled = true;
   try {
     await result(db.storage.from(bucket).remove([name]));
     status.textContent = 'Foto gelöscht.';
     await renderPhotos(list, removePhoto);
   } catch {
     status.textContent = 'Das Foto konnte nicht gelöscht werden.';
     button.disabled = false;
   }
 }

 form.onsubmit = async event => {
   event.preventDefault();
   const file = input.files[0];
   const extension = file && extensions[file.type];
   if (!extension || file.size > 5242880) {
     status.textContent = 'Bitte wähle ein JPG-, PNG- oder WebP-Bild bis 5 MB.';
     return;
   }
   submit.disabled = true;
   try {
     const name = Date.now() + '-' + crypto.randomUUID() + '.' + extension;
     await result(db.storage.from(bucket).upload(name, file, {contentType: file.type}));
     form.reset();
     status.textContent = 'Foto veröffentlicht.';
     await renderPhotos(list, removePhoto);
   } catch {
     status.textContent = 'Das Foto konnte nicht hochgeladen werden.';
   } finally {
     submit.disabled = false;
   }
 };
 renderPhotos(list, removePhoto);
 return panel;
}

const gallery = document.getElementById('hall-of-fame-photos');
if (gallery) renderPhotos(gallery);
