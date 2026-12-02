-- For the dedicated KSENY BROWSS test project. Change the project URL for a separate installation.
select cron.schedule('booking-telegram-minute','* * * * *',$job$
 select net.http_post(
  url:='https://nnypccwpvnaryosekvgp.supabase.co/functions/v1/booking-telegram/tick',
  headers:=jsonb_build_object('Content-Type','application/json','x-worker-secret',
   (select decrypted_secret from vault.decrypted_secrets where name='booking_telegram_worker')),
  body:='{}'::jsonb,timeout_milliseconds:=60000);
$job$);
