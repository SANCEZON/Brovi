alter table reviews drop constraint reviews_body_check, add check(char_length(body)<=2000),
 add column service_title text, add column dismissed boolean not null default false;
alter table portfolio add column review_id uuid references reviews(appointment_id) on delete set null;
create function submit_service_review(p_hash text,p_rating int,p_body text,p_name text,p_service uuid)
returns void language plpgsql set search_path=public as $$
declare visit uuid; title_snapshot text;
begin
 perform submit_review(p_hash,p_rating,p_body,p_name);
 select appointment_id into strict visit from booking_tokens where hash=p_hash;
 if p_service is not null then
 select title into title_snapshot from appointment_services where appointment_id=visit and service_id=p_service;
 if not found then raise exception 'invalid_services'; end if;
 update reviews set service_title=title_snapshot where appointment_id=visit;
 end if;
end $$;
create function queue_review() returns trigger language plpgsql set search_path=public as $$
begin
 insert into notification_queue(appointment_id,version,event,recipient,due_at)
 select id,version,'review_pending','admin',now() from appointments where id=new.appointment_id;
 return new;
end $$;
create trigger review_received after insert on reviews for each row execute function queue_review();
alter table reviews add column visited_at timestamptz;
update reviews r set visited_at=least(a.start_at,r.created_at,(select min(created_at) from appointment_events where appointment_id=a.id and to_status='completed')) from appointments a where a.id=r.appointment_id;
create function stamp_review_visit() returns trigger language plpgsql set search_path=public as $$
begin
 select least(a.start_at,new.created_at,(select min(created_at) from appointment_events where appointment_id=a.id and to_status='completed')) into new.visited_at from appointments a where a.id=new.appointment_id;
 return new;
end $$;
create trigger review_visit before insert on reviews for each row execute function stamp_review_visit();
revoke all on function submit_service_review(text,int,text,text,uuid),queue_review(),stamp_review_visit() from public,anon,authenticated;
grant execute on function submit_service_review(text,int,text,text,uuid) to service_role;
