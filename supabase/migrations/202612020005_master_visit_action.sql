create function master_visit_action(p_id uuid,p_version int,p_action text,p_start timestamptz default null,p_reason text default null)
returns void language plpgsql set search_path=public as $$
begin
 perform expire_pending();
 if not exists(select from appointments where id=p_id and version=p_version and status in ('pending','confirmed')) then raise exception 'proposal_changed'; end if;
 if p_action='move' then
  perform propose_move(p_id,p_start,p_reason);
 elsif p_action in ('confirmed','cancelled','rejected','completed') then
  perform transition_booking(p_id,p_action,'admin:telegram');
 else raise exception 'invalid_transition'; end if;
end $$;
revoke all on function master_visit_action(uuid,int,text,timestamptz,text) from public,anon,authenticated;
grant execute on function master_visit_action(uuid,int,text,timestamptz,text) to service_role;
