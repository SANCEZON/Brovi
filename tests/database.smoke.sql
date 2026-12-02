-- Run only on the dedicated test project. Everything rolls back.
begin;
update public.services set price_minor=10000*sort_order,duration_min=20+10*sort_order,active=true;
update public.studio set weekly='{"1":[["10:00","13:00"],["14:00","19:00"]],"2":[["10:00","13:00"],["14:00","19:00"]],"3":[["10:00","13:00"],["14:00","19:00"]],"4":[["10:00","13:00"],["14:00","19:00"]],"5":[["10:00","13:00"],["14:00","19:00"]],"6":[["10:00","13:00"],["14:00","19:00"]],"7":[["10:00","13:00"],["14:00","19:00"]]}';
do $$
declare
 requested_ids uuid[];
 incompatible_ids uuid[];
 test_day date := (now() at time zone 'Europe/Moscow')::date+1;
 slot record;
 a public.appointments;
 repeated public.appointments;
 request_id uuid := gen_random_uuid();
 manage_hash text := gen_random_uuid()::text;
 link_hash text := gen_random_uuid()::text;
 role_name text;
 table_name text;
begin
 foreach role_name in array array['anon','authenticated'] loop
   foreach table_name in array array['clients','appointments','booking_tokens','notification_queue'] loop
     if has_table_privilege(role_name,'public.'||table_name,'SELECT,INSERT,UPDATE,DELETE')
     then raise exception 'Private grants present for % on %',role_name,table_name; end if;
   end loop;
   if has_function_privilege(role_name,'public.transition_booking(uuid,text,text,text)','EXECUTE')
   then raise exception 'Public transition grant present for %',role_name; end if;
 end loop;
 select array_agg(id) into requested_ids from public.services where slug in ('correction','lamination');
 select array_agg(id) into incompatible_ids from public.services where slug in ('henna','dye');
 begin
   perform public.quote(incompatible_ids);
   raise exception 'Incompatible services accepted';
 exception when raise_exception then
   if sqlerrm<>'invalid_services' then raise; end if;
 end;
 select * into strict slot from public.availability(test_day,requested_ids) order by start_at limit 1;
 if slot.total<>30000 or slot.minutes<>70 or (slot.start_at at time zone 'Europe/Moscow')::time<>time '10:00'
 then raise exception 'Invalid quote or Moscow time'; end if;
 if exists(select 1 from public.availability(test_day,requested_ids) as v
    where (v.start_at at time zone 'Europe/Moscow')::time>time '11:50'
    and (v.start_at at time zone 'Europe/Moscow')::time<time '14:00')
 then raise exception 'Slot overlaps break'; end if;
 a:=public.create_booking(requested_ids,slot.start_at,slot.total,slot.minutes,'Синтетический клиент','+70000000000',
   '',request_id,'synthetic-test',manage_hash,link_hash,'dev-1');
 repeated:=public.create_booking(requested_ids,slot.start_at,slot.total,slot.minutes,'Синтетический клиент','+70000000000',
   '',request_id,'synthetic-test',manage_hash,link_hash,'dev-1');
 if a.id<>repeated.id or a.status<>'pending' then raise exception 'Idempotency or initial state failed'; end if;
 if exists(select 1 from public.availability(test_day,requested_ids) v where v.start_at=slot.start_at)
 then raise exception 'Pending booking does not block slot'; end if;
 begin
   perform public.edit_studio(jsonb_build_object('exceptions',jsonb_build_object(test_day::text,'[]'::jsonb)));
   raise exception 'Schedule conflict accepted';
 exception when raise_exception then
   if sqlerrm<>'schedule_conflict' then raise; end if;
 end;
 perform public.transition_booking(a.id,'confirmed','test');
 if (select count(*) from public.appointment_services where appointment_id=a.id)<>2
 then raise exception 'Invalid service snapshots'; end if;
 if not exists(select 1 from public.notification_queue where appointment_id=a.id and event='confirmed')
 then raise exception 'Missing confirmation outbox job'; end if;
 perform public.transition_booking(a.id,'cancelled','client');
 if not exists(select 1 from public.availability(test_day,requested_ids) v where v.start_at=slot.start_at)
 then raise exception 'Cancelled slot was not released'; end if;
end $$;
select 'booking_sql_smoke_passed' as result;
rollback;
