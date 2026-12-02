create function tick_limit(p_bucket text,p_max int) returns boolean language sql set search_path=public as $$
 insert into rate_limits values(p_bucket,1,now()+interval '1 minute')
 on conflict(bucket) do update set hits=case when rate_limits.until_at<=now() then 1 else rate_limits.hits+1 end,
 until_at=case when rate_limits.until_at<=now() then excluded.until_at else rate_limits.until_at end
 returning hits<=p_max;
$$;
create function expire_pending() returns void language plpgsql set search_path=public as $$
declare a appointments;
begin
 perform pg_advisory_xact_lock(91731);
 for a in update appointments set status='expired',version=version+1 where status='pending' and expires_at<=now() returning * loop
   insert into appointment_events(appointment_id,from_status,to_status,actor) values(a.id,'pending','expired','system');
   insert into notification_queue(appointment_id,version,event,recipient,due_at) values(a.id,a.version,'expired','client',now());
 end loop;
end $$;
create function quote(p_ids uuid[]) returns table(total bigint, minutes int) language plpgsql stable set search_path=public as $$
declare n int;
begin
 if cardinality(p_ids) not between 1 and 4 or p_ids is null then raise exception 'invalid_services'; end if;
 select count(*),sum(price_minor),sum(duration_min)::int into n,total,minutes from services
 where id=any(p_ids) and active and not archived and price_minor is not null and duration_min is not null;
 if n<>cardinality(p_ids) or exists(
   select 1 from studio cross join lateral jsonb_array_elements(incompatible) as pairs(pair)
   join services a on a.slug=pair->>0 join services b on b.slug=pair->>1 where a.id=any(p_ids) and b.id=any(p_ids)
 ) then raise exception 'invalid_services'; end if;
 return next;
end $$;
create function windows(p_day date, p_weekly jsonb,p_exceptions jsonb)
 returns table(first_at timestamptz,last_at timestamptz) language sql stable set search_path=public as $$
 select (p_day+(item->>0)::time) at time zone 'Europe/Moscow',
        (p_day+(item->>1)::time) at time zone 'Europe/Moscow'
 from jsonb_array_elements(coalesce(p_exceptions->p_day::text,p_weekly->(extract(isodow from p_day)::int::text),'[]')) as intervals(item);
$$;
create function availability(p_day date,p_ids uuid[],p_ignore uuid default null)
 returns table(start_at timestamptz,total bigint,minutes int) language sql stable set search_path=public as $$
 select distinct slot,q.total,q.minutes from studio s cross join quote(p_ids) q
 cross join lateral windows(p_day,s.weekly,s.exceptions) w
 cross join lateral generate_series(w.first_at,w.last_at-make_interval(mins=>q.minutes+s.buffer),make_interval(mins=>s.step)) as candidates(slot)
 where p_day between (now() at time zone 'Europe/Moscow')::date and (now() at time zone 'Europe/Moscow')::date+s.horizon-1
 and slot>=now()+make_interval(mins=>s.lead_min)
 and not exists(select 1 from appointments a where a.id is distinct from p_ignore
 and (a.status='confirmed' or (a.status='pending' and a.expires_at>now()))
 and tstzrange(a.start_at,a.occupied_until,'[)') && tstzrange(slot,slot+make_interval(mins=>q.minutes+s.buffer),'[)'))
 order by slot;
$$;
create function create_booking(p_ids uuid[],p_start timestamptz,p_total bigint,p_minutes int,p_name text,p_phone text,
 p_comment text,p_key uuid,p_fingerprint text,p_manage text,p_link text,p_policy text,p_actor text default 'client')
 returns appointments language plpgsql set search_path=public as $$
declare a appointments; s studio; q record; c uuid;
begin
 perform expire_pending();
 select * into a from appointments where idempotency_key=p_key;
 if found then
   if a.request_hash<>p_fingerprint then raise exception 'idempotency_conflict'; end if;
   return a;
 end if;
 select * into s from studio;
 select * into q from quote(p_ids);
 if q.total<>p_total or q.minutes<>p_minutes then raise exception 'quote_changed'; end if;
 if not exists(select 1 from availability((p_start at time zone 'Europe/Moscow')::date,p_ids) v where v.start_at=p_start)
 then raise exception 'slot_conflict'; end if;
 insert into clients(name,phone) values(p_name,p_phone)
 on conflict(phone) do update set name=excluded.name returning id into c;
 insert into appointments(client_id,start_at,end_at,occupied_until,buffer_min,duration_min,total_minor,status,expires_at,comment,idempotency_key,request_hash)
 values(c,p_start,p_start+make_interval(mins=>q.minutes),p_start+make_interval(mins=>q.minutes+s.buffer),s.buffer,q.minutes,q.total,
 'pending',least(p_start,now()+make_interval(mins=>s.pending_min)),p_comment,p_key,p_fingerprint) returning * into a;
 insert into appointment_services select a.id,id,title,price_minor,duration_min from services where id=any(p_ids);
 insert into appointment_events(appointment_id,to_status,actor) values(a.id,'pending',p_actor);
 insert into consent_records(appointment_id,policy_version) values(a.id,p_policy);
 insert into booking_tokens(hash,appointment_id,purpose,expires_at) values
 (p_manage,a.id,'manage',a.start_at+interval '90 days'),(p_link,a.id,'link',least(a.start_at+interval '1 day',now()+interval '7 days'));
 insert into notification_queue(appointment_id,version,event,recipient,due_at) values(a.id,a.version,'pending','admin',now());
 return a;
end $$;
create function transition_booking(p_id uuid,p_status text,p_actor text,p_reason text default null)
 returns appointments language plpgsql set search_path=public as $$
declare a appointments; old_status text; reminder int; s studio;
begin
 perform expire_pending();
 select * into a from appointments where id=p_id;
 if not found then raise exception 'not_found'; end if;
 if a.status=p_status then return a; end if;
 select * into s from studio;
 if p_actor='client' and (p_status<>'cancelled' or a.start_at<=now()+make_interval(mins=>s.cancel_min)) then raise exception 'cancel_closed'; end if;
 if not ((a.status='pending' and p_status in ('confirmed','rejected','cancelled')) or
 (a.status='confirmed' and (p_status='cancelled' or (p_status in ('completed','no_show') and a.start_at<=now()))))
 then raise exception 'invalid_transition'; end if;
 old_status:=a.status;
 update appointments set status=p_status,version=version+1 where id=p_id returning * into a;
 insert into appointment_events(appointment_id,from_status,to_status,actor,reason) values(a.id,old_status,p_status,p_actor,p_reason);
 insert into notification_queue(appointment_id,version,event,recipient,due_at)
 values(a.id,a.version,p_status,case when p_actor='client' then 'admin' else 'client' end,now());
 if p_status='confirmed' then
  foreach reminder in array s.reminders loop
   if reminder>0 and a.start_at-make_interval(mins=>reminder)>now() then
    insert into notification_queue(appointment_id,version,event,recipient,due_at)
    values(a.id,a.version,'reminder_'||reminder,'client',a.start_at-make_interval(mins=>reminder)) on conflict do nothing;
   end if;
  end loop;
 end if;
 return a;
end $$;
create function move_booking(p_id uuid,p_start timestamptz) returns appointments language plpgsql set search_path=public as $$
declare a appointments; s studio; finish timestamptz;
begin
 perform expire_pending();
 select * into a from appointments where id=p_id;
 select * into s from studio;
 finish:=p_start+make_interval(mins=>a.duration_min+a.buffer_min);
 if a.id is null or a.status not in ('pending','confirmed') or p_start<now()+make_interval(mins=>s.lead_min)
 or (p_start at time zone 'Europe/Moscow')::date >= (now() at time zone 'Europe/Moscow')::date+s.horizon
 or not exists(select 1 from windows((p_start at time zone 'Europe/Moscow')::date,s.weekly,s.exceptions)
 where p_start>=first_at and finish<=last_at and mod(extract(epoch from p_start-first_at),s.step*60)=0)
 then raise exception 'slot_conflict'; end if;
 update appointments set start_at=p_start,end_at=p_start+make_interval(mins=>duration_min),occupied_until=finish,
 expires_at=least(p_start,expires_at),version=version+1 where id=p_id returning * into a;
 insert into appointment_events(appointment_id,from_status,to_status,actor,reason) values(a.id,a.status,a.status,'admin','Перенос');
 insert into notification_queue(appointment_id,version,event,recipient,due_at) values(a.id,a.version,'moved','client',now());
 if a.status='confirmed' then
 insert into notification_queue(appointment_id,version,event,recipient,due_at)
 select a.id,a.version,'reminder_'||r,'client',a.start_at-make_interval(mins=>r)
 from unnest(s.reminders) r where r>0 and a.start_at-make_interval(mins=>r)>now() on conflict do nothing;
 end if;
 return a;
end $$;
create function edit_studio(p_data jsonb) returns void language plpgsql set search_path=public as $$
declare s studio;
begin
 perform expire_pending();
 select * into s from jsonb_populate_record((select st from studio st where st.id=1),p_data);
 if exists(select 1 from appointments a where a.start_at>now() and a.status in ('pending','confirmed')
 and not exists(select 1 from windows((a.start_at at time zone 'Europe/Moscow')::date,s.weekly,s.exceptions)
 where first_at<=a.start_at and last_at>=a.occupied_until))
 then raise exception 'schedule_conflict'; end if;
 update studio set public_data=s.public_data, step=s.step,horizon=s.horizon,buffer=s.buffer,lead_min=s.lead_min,
 pending_min=s.pending_min,cancel_min=s.cancel_min,weekly=s.weekly,exceptions=s.exceptions,reminders=s.reminders,incompatible=s.incompatible;
end $$;
create function edit_service(p_data jsonb) returns void language plpgsql set search_path=public as $$
begin
 perform pg_advisory_xact_lock(91731);
 insert into services select * from jsonb_populate_record(null::services,p_data || jsonb_build_object('id',coalesce((p_data->>'id')::uuid,gen_random_uuid())))
 on conflict(id) do update set slug=excluded.slug,title=excluded.title,description=excluded.description,
 result=excluded.result,recommendations=excluded.recommendations,image_path=excluded.image_path,
 price_minor=excluded.price_minor,duration_min=excluded.duration_min,active=excluded.active,archived=excluded.archived,sort_order=excluded.sort_order;
end $$;
create function claim_jobs() returns setof notification_queue language sql set search_path=public as $$
 update notification_queue set status='leased',lease_until=now()+interval '2 minutes',attempts=attempts+1
 where id in (select id from notification_queue where (status='queued' and due_at<=now()) or (status='leased' and lease_until<now())
 order by due_at limit 10 for update skip locked) returning *;
$$;
create function link_chat(p_hash text,p_user bigint,p_chat bigint) returns boolean language plpgsql set search_path=public as $$
declare a uuid;
begin
 update booking_tokens set used_at=now() where hash=p_hash and purpose='link' and expires_at>now() and used_at is null and revoked_at is null
 returning appointment_id into a;
 if a is null then return false; end if;
 insert into appointment_telegram values(a,p_user,p_chat) on conflict(appointment_id) do nothing;
 return found;
end $$;
create function submit_review(p_hash text,p_rating int,p_body text,p_name text) returns void language plpgsql set search_path=public as $$
declare a uuid;
begin
 update booking_tokens t set used_at=now() from appointments b where t.appointment_id=b.id and b.status='completed'
 and t.hash=p_hash and t.purpose='review' and t.used_at is null and t.revoked_at is null and t.expires_at>now()
 returning b.id into a;
 if a is null then raise exception 'not_found'; end if;
 insert into reviews(appointment_id,rating,body,display_name) values(a,p_rating,p_body,p_name);
end $$;
do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
 and proname in ('tick_limit','expire_pending','quote','windows','availability','create_booking','transition_booking','move_booking','edit_studio','edit_service','claim_jobs','link_chat','submit_review')
 loop
 execute format('revoke execute on function %s from public, anon, authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

