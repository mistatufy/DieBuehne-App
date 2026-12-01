-- Először hozz létre két Vault titkot a Supabase kezelőfelületén.
-- buehne_push_url = https://PROJEKT.supabase.co/functions/v1/notify
-- buehne_push_secret = ugyanaz az érték, mint az Edge PUSH_CRON_SECRET titka.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('buehne-push-dispatch', '15 seconds', $job$
 select net.http_post(
   url := (select decrypted_secret from vault.decrypted_secrets where name='buehne_push_url'),
   headers := jsonb_build_object('content-type','application/json','x-cron-secret',
     (select decrypted_secret from vault.decrypted_secrets where name='buehne_push_secret')),
   body := '{}'::jsonb,
   timeout_milliseconds := 10000
 ) where exists(select 1 from public.push_jobs where available_at<=now() or created_at<now()-interval '15 minutes');
$job$);