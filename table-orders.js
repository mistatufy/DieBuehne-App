import {$,db,el,result} from './shared.js';

const fields='id,table_no,items,total_cents,status';
const openStatuses=['pending','accepted'];
const euro=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const money=cents=>euro.format(cents/100);
const total=rows=>rows.reduce((sum,row)=>sum+row.total_cents,0);

function action(label,run){
 const button=el('button',label);
 button.type='button';
 button.onclick=run;
 return button;
}

function orderCard(row){
 const card=el('article','','card');
 card.append(el('h3',row.status==='pending'?'Wartet auf Bestätigung':'Angenommen'));
 const lines=el('ul');
 for(const item of row.items) lines.append(el('li',item.quantity+' × '+item.name+' · '+money(item.quantity*item.price_cents)));
 card.append(lines,el('p',money(row.total_cents),'price'));
 return card;
}

export function guestOrders(){
 const panel=el('section','','panel');
 panel.id='table-orders';
 panel.hidden=true;
 const status=el('p');
 status.setAttribute('role','status');
 const cartView=el('div');
 const scanMessage='Bitte scanne den QR-Code am Tisch.';
 const bill=$('#deckel-content') || el('div',scanMessage);
 if(!bill.isConnected){
   const deckel=el('section','','panel');
   deckel.id='mein-deckel';
   deckel.append(el('h2','Mein Deckel'),bill);
   $('#service').after(deckel);
 }
 const payment=el('details','','card');
 payment.hidden=true;
 const paymentStatus=el('p');
 paymentStatus.setAttribute('role','status');
 function paymentMessage(message,error=false){
   paymentStatus.textContent=message;
   paymentStatus.style.color=error?'#ff8b8b':'';
 }
 let paymentPending=false;
 async function askForPayment(method){
   if(!table || paymentPending) return;
   const checkoutTable=table;
   paymentPending=true;
   cash.disabled=card.disabled=true;
   try{
     const chosen=await result(db.rpc('request_table_payment',{p_method:method}));
     if(table!==checkoutTable) return;
     paymentMessage((chosen==='karte'?'Kartenzahlung':'Barzahlung')+' angefragt. Der Service kommt zu deinem Tisch.');
   }catch(error){
     if(table!==checkoutTable) return;
     paymentMessage(error.message==='SESSION_REQUIRED'
       ? 'Bitte scanne den QR-Code am Tisch erneut.'
       : 'Die Anfrage konnte nicht gesendet werden. Bitte rufe den Service.',true);
     cash.disabled=card.disabled=false;
   }finally{
     if(table===checkoutTable) paymentPending=false;
   }
 }
 const cash=action('Bar',()=>askForPayment('bar'));
 const card=action('Karte',()=>askForPayment('karte'));
 const unavailable=action('',()=>paymentMessage('Fehler: Zahlung auf Deckel ist nicht möglich.',true));
 unavailable.append(el('s','Deckel'));
 payment.append(el('summary','Zahlen'),cash,card,unavailable,paymentStatus);
 bill.after(payment);
 const menuLink=el('a','Speisekarte öffnen','button');
 menuLink.href='#menu';
 const cartLink=el('a','Zum Warenkorb','button');
 cartLink.href='#mein-deckel';
 cartLink.hidden=true;
 $('#items').before(cartLink);
 panel.append(menuLink,cartView,status);
 bill.before(panel);
 const cart=new Map();
 let table, requestId, busy=false, revision=0;

 function renderCart(){
   const lines=el('ul');
   for(const [id,item] of cart){
     const line=el('li',item.quantity+' × '+item.name+' · '+money(item.quantity*item.price_cents)+' ');
     const remove=action('−',()=>{
       if(item.quantity===1) cart.delete(id);
       else item.quantity--;
       requestId=null;
       renderCart();
     });
     remove.setAttribute('aria-label',item.name+' einmal entfernen');
     remove.disabled=busy;
     line.append(remove);
     lines.append(line);
   }
   const send=action('Bestellung senden',submit);
   send.disabled=busy || !cart.size;
   const items=[...cart.values()];
   const quantity=items.reduce((sum,item)=>sum+item.quantity,0);
   cartLink.textContent='Warenkorb ('+quantity+')';
   cartView.replaceChildren(el('h3','Warenkorb'));
   if(!quantity){
     cartView.append(el('p','Dein Warenkorb ist leer.'));
     return;
   }
   cartView.append(lines,el('p','Summe '+money(items.reduce((sum,item)=>sum+item.quantity*item.price_cents,0)),'price'),send);
 }

 async function submit(){
   if(busy || !table || !cart.size) return;
   const orderingTable=table;
   busy=true;
   renderCart();
   try{
     requestId ||= crypto.randomUUID();
     const items=[...cart].map(([id,{quantity,price_cents}])=>({id,quantity,price_cents}));
     await result(db.rpc('place_table_order',{p_id:requestId,p_table:orderingTable,p_items:items}));
     if(table!==orderingTable) return;
     cart.clear();
     requestId=null;
     status.textContent='Bestellung gesendet.';
     await refresh();
   }catch(error){
     if(table!==orderingTable) return;
     status.textContent=error.message==='MENU_CHANGED'
       ? 'Die Karte hat sich geändert. Bitte lade die Seite neu und wähle erneut.'
       : error.message==='PAYMENT_PENDING' ? 'Die Barzahlung läuft bereits.' : 'Bestellung konnte nicht bestätigt werden. Bitte erneut versuchen.';
   }finally{
     busy=false;
     renderCart();
   }
 }

 async function refresh(){
   const current=++revision;
   if(!table) return;
   try{
     const rows=await result(db.from('table_orders').select(fields).eq('table_no',table).in('status',openStatuses).order('created_at'));
     if(current!==revision) return;
     const accepted=rows.filter(row=>row.status==='accepted');
     bill.replaceChildren(el('p','Tisch '+table),el('p','Offener Betrag '+money(total(accepted)),'price'),el('h3','Offene Bestellungen'));
     bill.append(...(rows.length ? rows.map(orderCard) : [el('p','Noch keine Bestellungen.')]));
   }catch{
     if(current===revision) bill.replaceChildren(el('p','Rechnung konnte nicht geladen werden.'));
   }
 }

 return {
   setTable(next){
     if(next!==table){
       table=next;
       cart.clear();
       requestId=null;
       bill.textContent=table?'':scanMessage;
       payment.hidden=!table;
       payment.open=false;
       paymentPending=false;
       cash.disabled=card.disabled=false;
       paymentMessage('');
       status.textContent='';
       panel.hidden=!table;
       cartLink.hidden=!table;
       renderCart();
     }
     return refresh();
   },
   button(item){
     return action('In den Warenkorb',()=>{
       if(busy || !table) return;
       const previous=cart.get(item.id);
       if(previous?.quantity>=20 || (!previous && cart.size>=30)){
         status.textContent='Maximal 30 verschiedene Artikel und 20 Stück je Artikel pro Bestellung.';
         return;
       }
       cart.set(item.id,{name:item.name,price_cents:item.price_cents,quantity:(previous?.quantity||0)+1});
       requestId=null;
       status.textContent=item.name+' im Warenkorb.';
       renderCart();
     });
   }
 };
}

export function staffOrders(){
 const panel=el('section','','panel');
 const status=el('p');
 status.setAttribute('role','status');
 const list=el('div');
 panel.append(el('h2','Offene Tische'),status,list);
 const expandedTables=new Set();
 $('#secure').prepend(panel);
 let stopped=false, busy=false, revision=0;

 async function update(button,table,id,state){
   if(busy || stopped) return;
   busy=true;
   button.disabled=true;
   try{
     await result(db.rpc('manage_table_order',{p_table:table,p_order:id,p_action:state}));
     status.textContent='Gespeichert.';
   }catch(error){
     status.textContent=error.message==='PENDING_ORDERS'?'Bitte zuerst alle offenen Bestellungen bearbeiten.':'Änderung konnte nicht bestätigt werden.';
   }finally{
     busy=false;
     await load();
     button.disabled=false;
   }
 }

 async function load(){
   const current=++revision;
   try{
     const rows=await result(db.from('table_orders').select(fields).in('status',openStatuses).order('created_at'));
     if(stopped || busy || current!==revision) return;
     const tables=new Map();
     for(const row of rows){
       if(!tables.has(row.table_no)) tables.set(row.table_no,[]);
       tables.get(row.table_no).push(row);
     }
     for(const table of expandedTables){
       if(!tables.has(table)) expandedTables.delete(table);
     }
     list.replaceChildren(...[...tables].sort(([a],[b])=>a-b).map(([table,orders])=>{
       const group=el('details','','card');
       group.open=expandedTables.has(table);
       group.ontoggle=()=>{
         if(!group.isConnected) return;
         if(group.open) expandedTables.add(table);
         else expandedTables.delete(table);
       };
       const accepted=orders.filter(row=>row.status==='accepted');
       const pending=orders.length-accepted.length;
       const summary='Tisch '+table+(pending===1?' · 1 neue Bestellung':pending?' · '+pending+' neue Bestellungen':'');
       group.append(el('summary',summary),el('p','Bestätigte Summe '+money(total(accepted)),'price'));
       for(const row of orders){
         const card=orderCard(row);
         if(row.status==='pending'){
           for(const [label,state] of [['Annehmen','accepted'],['Ablehnen','rejected']]){
             card.append(action(label,event=>update(event.currentTarget,table,row.id,state)));
           }
         }
         group.append(card);
       }
       return group;
     }));
     if(!tables.size) list.append(el('p','Keine offenen Tische.'));
   }catch{
     if(!stopped && current===revision) list.replaceChildren(el('p','Bestellungen konnten nicht geladen werden.'));
   }
 }
 load();
 const timer=setInterval(load,5000);
 return ()=>{stopped=true;clearInterval(timer);panel.remove();};
}
