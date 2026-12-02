create or replace function public.edit_studio(p_data jsonb) returns void language plpgsql set search_path=public as $$
declare s studio;
begin
 perform expire_pending();
 select * into s from jsonb_populate_record((select st from studio st where st.id=1),p_data);
 if exists(select 1 from appointments a where a.start_at>now() and a.status in ('pending','confirmed')
 and not exists(select 1 from windows((a.start_at at time zone 'Europe/Moscow')::date,s.weekly,s.exceptions)
 where first_at<=a.start_at and last_at>=a.occupied_until))
 then raise exception 'schedule_conflict'; end if;
 update studio set public_data=s.public_data, step=s.step,horizon=s.horizon,buffer=s.buffer,lead_min=s.lead_min,
 pending_min=s.pending_min,cancel_min=s.cancel_min,weekly=s.weekly,exceptions=s.exceptions,reminders=s.reminders,incompatible=s.incompatible where id=1;
end $$;
