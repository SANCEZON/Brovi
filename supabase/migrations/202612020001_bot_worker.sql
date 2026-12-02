create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault cascade;

create table public.telegram_bot_config (
 id boolean primary key default true check(id),
 username text not null
);
alter table public.telegram_bot_config enable row level security;
revoke all on public.telegram_bot_config from anon, authenticated;
grant select,insert,update on public.telegram_bot_config to service_role;
alter table public.appointments add column web_origin text;

select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,'booking_telegram_worker');
create function public.telegram_worker_allowed(candidate text) returns boolean
 language sql security definer set search_path='' as $$
 select exists(select from vault.decrypted_secrets where name='booking_telegram_worker' and decrypted_secret=candidate)
$$;
revoke all on function public.telegram_worker_allowed(text) from public,anon,authenticated;
grant execute on function public.telegram_worker_allowed(text) to service_role;
