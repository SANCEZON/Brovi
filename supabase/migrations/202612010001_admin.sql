-- Keep catalogue links consistent when the master changes a page address.
create function public.sync_service_links() returns trigger language plpgsql set search_path=public as $$
declare replacement text;
begin
 if tg_op='UPDATE' then
  replacement:=new.slug;
  if replacement=old.slug then return null; end if;
 end if;
 update portfolio set service_slugs=case when replacement is null then array_remove(service_slugs,old.slug)
 else array_replace(service_slugs,old.slug,replacement) end where old.slug=any(service_slugs);
 update studio set incompatible=(select coalesce(jsonb_agg(case when replacement is null then pair
 else (select jsonb_agg(case when val=old.slug then replacement else val end order by n)
 from jsonb_array_elements_text(pair) with ordinality as elems(val,n)) end),'[]'::jsonb)
 from jsonb_array_elements(incompatible) as pairs(pair) where replacement is not null or not pair ? old.slug)
 where incompatible @> jsonb_build_array(jsonb_build_array(old.slug));
 return null;
end $$;
create trigger service_links after update of slug or delete on public.services for each row execute function public.sync_service_links();

-- Keep the private source. Remove its former public copy after the content edit commits.
create table public.retired_media(path text primary key, eligible_at timestamptz not null default now());
alter table public.retired_media enable row level security;
revoke all on public.retired_media from anon, authenticated;
grant select,insert,delete on public.retired_media to service_role;
create function public.retire_media() returns trigger language plpgsql set search_path=public as $$
declare old_image jsonb; current_row jsonb:='{}';
begin
 if tg_op='UPDATE' then current_row:=to_jsonb(new); end if;
 for old_image in select value from jsonb_path_query(to_jsonb(old),'strict $.** ? (@.type() == "string")') as paths(value)
 loop
  if old_image#>>'{}' ~ '^/media/published/[a-f0-9-]+\.(jpg|png|webp)$'
  and not exists(select 1 from jsonb_path_query(current_row,'strict $.** ? (@.type() == "string")') as paths(value) where value=old_image)
  then insert into retired_media(path) values(old_image#>>'{}') on conflict(path) do update set eligible_at=now(); end if;
 end loop;
 return null;
end $$;
do $$ declare t text;
begin
 foreach t in array array['services','portfolio','promotions','studio'] loop
  execute format('create trigger retire_media after update or delete on public.%I for each row execute function public.retire_media()',t);
 end loop;
end $$;
create function public.unused_public_media() returns setof public.retired_media language sql set search_path=public as $$
 select r.* from retired_media r where r.eligible_at<=now() and
 not exists(select from services where image_path=r.path) and
 not exists(select from portfolio where r.path in(image_path,before_path,after_path)) and
 not exists(select from promotions where image_path=r.path) and
 not exists(select from studio where public_data->>'certificate_path'=r.path or public_data->'certificates' @> jsonb_build_array(jsonb_build_object('path',r.path)))
 limit 20
$$;
revoke execute on function public.sync_service_links(),public.retire_media(),public.unused_public_media() from public,anon,authenticated;
grant execute on function public.unused_public_media() to service_role;
