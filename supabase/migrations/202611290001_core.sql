create extension if not exists pgcrypto with schema extensions;
create table services (
 id uuid primary key default gen_random_uuid(), slug text unique not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), title text not null,
 description text not null default '', result text, recommendations text, image_path text, price_minor int check(price_minor>=0),
 duration_min int check(duration_min between 1 and 720), active boolean not null default false,
 archived boolean not null default false, sort_order int not null default 0
);
insert into services (slug,title,description,sort_order) values
 ('correction','Коррекция','Оформление контура и коррекция формы бровей.',1),
 ('lamination','Ламинирование','Укладка волосков с учётом направления их роста.',2),
 ('dye','Окрашивание краской','Подбор оттенка и окрашивание бровей краской.',3),
 ('henna','Окрашивание хной','Подбор оттенка и окрашивание бровей хной.',4);
create table studio (
 id int primary key default 1 check(id=1), public_data jsonb not null default '{}',
 step int not null default 15 check(step between 5 and 120),
 horizon int not null default 30 check(horizon between 1 and 180),
 buffer int not null default 0 check(buffer between 0 and 180),
 lead_min int not null default 60 check(lead_min between 0 and 10080),
 pending_min int not null default 1440 check(pending_min between 1 and 10080),
 cancel_min int not null default 120 check(cancel_min between 0 and 10080),
 reminders int[] not null default array[1440,120],
 weekly jsonb not null default '{}', exceptions jsonb not null default '{}',
 incompatible jsonb not null default '[["dye","henna"]]'
);
insert into studio default values;
create table clients (
 id uuid primary key default gen_random_uuid(), name text not null, phone text unique not null,
 note text, created_at timestamptz not null default now()
);
create table appointments (
 id uuid primary key default gen_random_uuid(), public_number bigint generated always as identity,
 client_id uuid not null references clients, start_at timestamptz not null, end_at timestamptz not null,
 occupied_until timestamptz not null, buffer_min int not null, duration_min int not null, total_minor bigint not null,
 status text not null check(status in ('pending','confirmed','rejected','cancelled','expired','completed','no_show')),
 expires_at timestamptz not null, comment text, idempotency_key uuid unique not null, request_hash text not null,
 version int not null default 1, created_at timestamptz not null default now(),
 check(start_at<end_at and end_at<=occupied_until),
 exclude using gist (tstzrange(start_at,occupied_until,'[)') with &&) where (status in ('pending','confirmed'))
);
create index appointments_start on appointments(start_at);
create index appointments_pending on appointments(expires_at) where status='pending';
create table appointment_services (
 appointment_id uuid references appointments, service_id uuid references services,
 title text not null, price_minor int not null, duration_min int not null, primary key(appointment_id,service_id)
);
create table appointment_events (
 id bigint generated always as identity primary key, appointment_id uuid not null references appointments,
 from_status text, to_status text not null, actor text not null, reason text, created_at timestamptz not null default now()
);
create table booking_tokens (
 hash text primary key, appointment_id uuid not null references appointments,
 purpose text not null check(purpose in ('manage','link','review')), expires_at timestamptz not null,
 used_at timestamptz, revoked_at timestamptz
);
create table consent_records (
 appointment_id uuid primary key references appointments, policy_version text not null,
 purpose text not null default 'booking', consent_at timestamptz not null default now()
);
create table reviews (
 appointment_id uuid primary key references appointments, rating int not null check(rating between 1 and 5),
 body text not null check(char_length(body) between 10 and 2000), display_name text not null,
 published boolean not null default false, created_at timestamptz not null default now()
);
create table portfolio (
 id uuid primary key default gen_random_uuid(), description text not null, image_path text, before_path text,
 after_path text, tags text[] not null default '{}', service_slugs text[] not null default '{}',
 aspect text not null default '4/3', before_position text not null default '50% 50%', after_position text not null default '50% 50%',
 published boolean not null default false, featured boolean not null default false, sort_order int not null default 0,
 check(image_path is not null or (before_path is not null and after_path is not null))
);
create table promotions (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null, image_path text,
 cta text, starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 active boolean not null default false, sort_order int not null default 0
);
create table appointment_telegram (
 appointment_id uuid primary key references appointments, user_id bigint not null, chat_id bigint not null
);
create table notification_queue (
 id bigint generated always as identity primary key, appointment_id uuid not null references appointments,
 version int not null, event text not null, recipient text not null check(recipient in ('admin','client')),
 due_at timestamptz not null, status text not null default 'queued', attempts int not null default 0,
 lease_until timestamptz, last_error text, unique(appointment_id,version,event,recipient)
);
create index notifications_due on notification_queue(due_at) where status='queued';
create table telegram_updates (id bigint primary key, processed_at timestamptz not null default now());
create table rate_limits (bucket text primary key, hits int not null, until_at timestamptz not null);
do $$
declare t text;
begin
 foreach t in array array['services','studio','clients','appointments','appointment_services','appointment_events',
 'booking_tokens','consent_records','reviews','portfolio','promotions','appointment_telegram','notification_queue','telegram_updates','rate_limits']
 loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('published','published',true,5242880,array['image/jpeg','image/png','image/webp']),
 ('drafts','drafts',false,5242880,array['image/jpeg','image/png','image/webp']);

