create or replace function transition_booking(p_id uuid,p_status text,p_actor text,p_reason text default null)
returns appointments language plpgsql set search_path=public as $$
begin
 perform pg_advisory_xact_lock(91731);
 if not (p_actor like 'admin:%' and p_status='cancelled') and exists(select from appointments where id=p_id and status='pending' and move_reason is not null)
 then raise exception 'proposal_changed'; end if;
 return apply_booking_transition(p_id,p_status,p_actor,p_reason);
end $$;
