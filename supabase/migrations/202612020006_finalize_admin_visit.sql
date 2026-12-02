create function finalize_admin_visit(p_id uuid,p_version int,p_status text,p_actor text)
returns void language plpgsql set search_path=public as $$
declare a appointments;
begin
 perform pg_advisory_xact_lock(91731);
 select * into a from appointments where id=p_id for update;
 if not found or a.status<>'confirmed' or a.version is distinct from p_version then raise exception 'proposal_changed'; end if;
 if p_actor is null or p_actor not like 'admin:%' or p_status is null or p_status not in ('completed','no_show') then raise exception 'invalid_transition'; end if;
 if p_status='no_show' or a.start_at<=now() then
  perform transition_booking(p_id,p_status,p_actor);
  return;
 end if;
 update appointments set status='completed',version=version+1 where id=p_id returning * into a;
 insert into appointment_events(appointment_id,from_status,to_status,actor,reason)
 values(a.id,'confirmed','completed',p_actor,'Мастер подтвердил досрочное завершение визита');
 insert into notification_queue(appointment_id,version,event,recipient,due_at)
 values(a.id,a.version,'completed','client',now());
end $$;
revoke all on function finalize_admin_visit(uuid,int,text,text) from public,anon,authenticated;
grant execute on function finalize_admin_visit(uuid,int,text,text) to service_role;
