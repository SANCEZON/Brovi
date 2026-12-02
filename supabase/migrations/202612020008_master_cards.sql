alter table portfolio add column title text;
create function master_slots(p_id uuid,p_day date) returns table(slot timestamptz)
language sql stable set search_path=public as $$
 select distinct t from appointments a cross join studio s cross join lateral windows(p_day,s.weekly,s.exceptions) w
 cross join lateral generate_series(w.first_at,w.last_at-make_interval(mins=>a.duration_min+a.buffer_min),make_interval(mins=>s.step)) g(t)
 where a.id=p_id and (a.status='confirmed' or a.status='pending' and a.expires_at>now())
 and p_day between (now() at time zone 'Europe/Moscow')::date and (now() at time zone 'Europe/Moscow')::date+s.horizon-1
 and t<>a.start_at and t>=now()+make_interval(mins=>s.lead_min)
 and not exists(select from appointments b where b.id<>a.id and (b.status='confirmed' or b.status='pending' and b.expires_at>now())
 and tstzrange(t,t+make_interval(mins=>a.duration_min+a.buffer_min),'[)') && tstzrange(b.start_at,b.occupied_until,'[)'))
 order by t;
$$;


revoke all on function master_slots(uuid,date) from public,anon,authenticated;
grant execute on function master_slots(uuid,date) to service_role;
create table telegram_master_cards(
 chat_id bigint not null,message_id bigint not null, appointment_id uuid not null references appointments on delete cascade,
 kind text not null check(kind in ('visit','review')), revision bigint not null default 1, dirty boolean not null default true,
 primary key(chat_id,message_id)
);
alter table telegram_master_cards enable row level security;
revoke all on telegram_master_cards from public,anon,authenticated;
grant all on telegram_master_cards to service_role;
create index telegram_card_visit on telegram_master_cards(appointment_id,kind);
create function dirty_master_cards() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_table_name='appointments' then
 update telegram_master_cards set revision=revision+1,dirty=true where appointment_id=new.id and kind='visit';
 else
 update telegram_master_cards set revision=revision+1,dirty=true where appointment_id=old.appointment_id and kind='review';
 end if;
 return null;
end $$;
create trigger visit_card_change after update of version on appointments for each row execute function dirty_master_cards();
create trigger review_card_change after update of published,dismissed or delete on reviews for each row execute function dirty_master_cards();
revoke all on function dirty_master_cards() from public,anon,authenticated;
