alter table appointments add column move_reason text, add column move_from timestamptz;
alter function transition_booking(uuid,text,text,text) rename to apply_booking_transition;
create function transition_booking(p_id uuid,p_status text,p_actor text,p_reason text default null)
returns appointments language plpgsql set search_path=public as $$
begin
 perform pg_advisory_xact_lock(91731);
 if exists(select from appointments where id=p_id and status='pending' and move_reason is not null)
 then raise exception 'proposal_changed'; end if;
 return apply_booking_transition(p_id,p_status,p_actor,p_reason);
end $$;

create function propose_move(p_id uuid,p_start timestamptz,p_reason text)
returns void language plpgsql set search_path=public as $$
declare a appointments;
begin
 perform expire_pending();
 select * into strict a from appointments where id=p_id;
 if nullif(trim(p_reason),'') is null or length(p_reason)>500 or p_start is null or p_start=a.start_at
 then raise exception 'invalid_proposal'; end if;
 perform move_booking(p_id,p_start);
 update appointments set move_from=coalesce(move_from,a.start_at),move_reason=trim(p_reason),status='pending',expires_at=p_start where id=p_id;
 insert into appointment_events(appointment_id,from_status,to_status,actor,reason)
 values(p_id,a.status,'pending','admin','Мастер предложил перенос: '||trim(p_reason));
end $$;

create function alternative_slots(p_id uuid,p_day date) returns table(slot timestamptz)
language sql stable set search_path=public as $$
 select distinct t from appointments a cross join studio s cross join lateral windows(p_day,s.weekly,s.exceptions) w
 cross join lateral generate_series(w.first_at,w.last_at-make_interval(mins=>a.duration_min+a.buffer_min),make_interval(mins=>s.step)) g(t)
 where a.id=p_id and a.status='pending' and a.move_reason is not null and a.expires_at>now()
 and p_day between (now() at time zone 'Europe/Moscow')::date and (now() at time zone 'Europe/Moscow')::date+s.horizon-1
 and t<>a.start_at and t>=now()+make_interval(mins=>s.lead_min)
 and not exists(select from appointments b where b.id<>a.id and (b.status='confirmed' or b.status='pending' and b.expires_at>now())
 and tstzrange(t,t+make_interval(mins=>a.duration_min+a.buffer_min),'[)') && tstzrange(b.start_at,b.occupied_until,'[)'))
 order by t;
$$;

create function answer_move(p_id uuid,p_version int,p_action text,p_start timestamptz default null)
returns appointments language plpgsql set search_path=public as $$
declare a appointments; msg text;
begin
 perform expire_pending();
 select * into a from appointments where id=p_id;
 if a.id is null or a.move_reason is null or a.status<>'pending' or a.version is distinct from p_version then raise exception 'proposal_changed'; end if;
 if p_action='alternative' then
  if not exists(select from alternative_slots(p_id,(p_start at time zone 'Europe/Moscow')::date) where slot=p_start) then raise exception 'slot_conflict'; end if;
  perform move_booking(p_id,p_start);
  update appointments set move_reason=null,move_from=null,version=version+1,expires_at=least(p_start,now()+make_interval(mins=>(select pending_min from studio))) where id=p_id returning * into a;
  msg:='Клиент выбрал другое время. Требуется подтверждение мастера.';
  insert into appointment_events(appointment_id,to_status,actor,reason) values(p_id,'pending','client',msg);
 elsif p_action in ('accept','cancel') then
  msg:=case when p_action='accept' then 'Клиент согласился на перенос' else 'Клиент отменил визит после предложения переноса' end;
  update appointments set move_reason=null,move_from=null where id=p_id;
  a:=apply_booking_transition(p_id,case when p_action='accept' then 'confirmed' else 'cancelled' end,'client_response',msg);
 else raise exception 'invalid_transition'; end if;
 insert into notification_queue(appointment_id,version,event,recipient,due_at) values(p_id,a.version,'move_'||p_action,'admin',now());
 return a;
end $$;
revoke all on function transition_booking(uuid,text,text,text),propose_move(uuid,timestamptz,text),answer_move(uuid,int,text,timestamptz),alternative_slots(uuid,date) from public,anon,authenticated;
grant execute on function transition_booking(uuid,text,text,text),propose_move(uuid,timestamptz,text),answer_move(uuid,int,text,timestamptz),alternative_slots(uuid,date) to service_role;
