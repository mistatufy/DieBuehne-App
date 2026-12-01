import {createClient} from 'npm:@supabase/supabase-js@2.102.1';
import webpush from 'npm:web-push@3.6.7';

const env = (name:string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const descriptions:Record<string,string> = {service:'Service benötigt',bill:'Rechnung bitte',order_help:'Etwas nachbestellen',clean:'Tisch reinigen',help:'Hilfe benötigt',other:'Neue Anfrage'};
const origins = new Set(env('APP_ORIGINS').split(',').map(value=>value.trim()).filter(Boolean));

function validEndpoint(endpoint:string) {
 try{
   const url=new URL(endpoint);
   return url.protocol==='https:' && !url.port && !url.username && !url.password &&
     (['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns.windows.com'].includes(url.hostname) ||
      url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com'));
 }catch{return false;}
}
async function send(row:{endpoint:string,subscription:object},payload:object) {
 const sub=row.subscription as {endpoint?:string,keys?:{p256dh?:string,auth?:string}};
 if (!validEndpoint(row.endpoint) || sub?.endpoint!==row.endpoint || !sub.keys?.p256dh || !sub.keys.auth) return false;
 try{
   await webpush.sendNotification(sub as Parameters<typeof webpush.sendNotification>[0],JSON.stringify(payload),{TTL:120,timeout:6000,vapidDetails:{
      subject:env('VAPID_SUBJECT'),publicKey:env('VAPID_PUBLIC_KEY'),privateKey:env('VAPID_PRIVATE_KEY')
   }});
   return true;
 }catch(error){
   const code=(error as {statusCode?:number}).statusCode;
   if(code===404||code===410){
     await service.from('push_subscriptions').delete().eq('endpoint',row.endpoint);
     return false;
   }
   throw error;
 }
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers:Record<string,string>={Vary:'Origin','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
 const reply=(status:number,body:object)=>Response.json(body,{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'method'});
 try{
   const cronKey=env('PUSH_CRON_SECRET');
   if(cronKey && req.headers.get('x-cron-secret')===cronKey){
     const {data:jobs,error:claimError}=await service.rpc('claim_push_jobs');
     if(claimError)throw claimError;
     const {data:subscriptions,error:subscriptionError}=await service.from('push_subscriptions').select('endpoint,subscription');
     if(subscriptionError)throw subscriptionError;
     for (const job of jobs) {
       const {data:request,error:requestError}=await service.from('service_requests').select('status').eq('id',job.request_id).single();
       if(requestError)throw requestError;
       if(!['sent','seen'].includes(request.status)){
         await service.from('push_jobs').delete().eq('id',job.id);
         continue;
       }
       const outcomes=await Promise.allSettled(subscriptions.map(row=>send(row,{title:'DIE BÜHNE · Service',body:'Tisch '+job.table_no+' · '+descriptions[job.kind],tag:'buehne-'+job.id})));
       if(outcomes.every(outcome=>outcome.status==='fulfilled'))await service.from('push_jobs').delete().eq('id',job.id);
     }
     await service.from('push_jobs').delete().lt('created_at',new Date(Date.now()-15*60000).toISOString());
     return reply(200,{processed:jobs.length});
   }
   if(!origins.has(origin))return reply(403,{error:'origin'});
   const token=req.headers.get('authorization')?.replace(/^Bearer /i,'')||'';
   const {data:{user}}=await service.auth.getUser(token);
   if(!user)return reply(401,{error:'auth'});
   const {action,endpoint}=await req.json();
   if(action!=='test'||typeof endpoint!=='string'||!validEndpoint(endpoint))return reply(400,{error:'request'});
   const {data,error}=await service.from('push_subscriptions').select('endpoint,subscription').eq('staff_id',user.id).eq('endpoint',endpoint).maybeSingle();
   if(error||!data)return reply(403,{error:'role'});
   const delivered=await send(data,{title:'DIE BÜHNE · Test',body:'Hintergrundmeldungen sind aktiv.',tag:'buehne-test'});
   return reply(delivered?200:410,{sent:delivered});
 }catch{return reply(500,{error:'push delivery failed'});}
});