-- Phase 1.5 scan snapshots, append-only interactions, and confirmed meals.
alter table public.plate_scans
  add column scan_uuid uuid unique,
  add column menu_type_slug text,
  add column station_results jsonb check (
    jsonb_typeof(station_results) = 'object' and pg_column_size(station_results) < 32768
  );
create index plate_scans_created_at_idx on public.plate_scans (created_at);
grant insert (scan_uuid, menu_type_slug, served_on, station_results)
  on public.plate_scans to authenticated;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.plate_scan_events (
  scan_uuid uuid not null references public.plate_scans (scan_uuid) on delete cascade,
  sequence integer not null check (sequence between 1 and 1000),
  action text not null check (action in ('open', 'add', 'remove')),
  item jsonb not null check (jsonb_typeof(item) = 'object' and pg_column_size(item) < 1024),
  primary key (scan_uuid, sequence)
);

create table public.plate_scan_meals (
  scan_uuid uuid primary key references public.plate_scans (scan_uuid) on delete cascade,
  meal_id bigint not null unique references public.meals (id) on delete cascade,
  selections jsonb not null
);

create table public.plate_scan_vectors (
  scan_uuid uuid primary key references public.plate_scans (scan_uuid) on delete cascade,
  representation jsonb not null check (
    jsonb_typeof(representation) = 'object' and pg_column_size(representation) < 4096
  )
);

create table private.plate_scan_vector_consent (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token uuid not null unique,
  changed_at timestamptz not null default now()
);

alter table public.plate_scan_events enable row level security;
alter table public.plate_scan_meals enable row level security;
alter table public.plate_scan_vectors enable row level security;
alter table private.plate_scan_vector_consent enable row level security;
revoke all on public.plate_scan_events, public.plate_scan_meals, public.plate_scan_vectors
  from public, anon, authenticated;

create function private.add_plate_scan_event(p_scan uuid, p_sequence integer, p_action text, p_item jsonb)
returns void language sql security definer set search_path = ''
as $$
  insert into public.plate_scan_events (scan_uuid, sequence, action, item)
  select scan_uuid, p_sequence, p_action, p_item
  from public.plate_scans where scan_uuid = p_scan and user_id = (select auth.uid())
  on conflict (scan_uuid, sequence) do nothing;
$$;

create function private.set_plate_scan_vector_consent(p_allow boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_token uuid := gen_random_uuid();
begin
  if v_user is null then return null; end if;
  insert into private.plate_scan_vector_consent (user_id, token)
  values (v_user, v_token)
  on conflict (user_id) do update set token = excluded.token, changed_at = now();

  if not p_allow then
    delete from public.plate_scan_vectors v using public.plate_scans s
    where v.scan_uuid = s.scan_uuid and s.user_id = v_user;
    return null;
  end if;
  return v_token;
end;
$$;

create function private.save_plate_scan_vector(p_scan uuid, p_token uuid, p_vector jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  -- Serialize with revocation, so stale in-flight writes cannot restore vectors.
  perform 1 from private.plate_scan_vector_consent
  where user_id = (select auth.uid()) and token = p_token
  for update;
  if not found then return; end if;
  insert into public.plate_scan_vectors (scan_uuid, representation)
  select scan_uuid, p_vector
  from public.plate_scans where scan_uuid = p_scan and user_id = (select auth.uid())
  on conflict (scan_uuid) do nothing;
end;
$$;

revoke all on function private.add_plate_scan_event(uuid, integer, text, jsonb),
  private.set_plate_scan_vector_consent(boolean), private.save_plate_scan_vector(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.add_plate_scan_event(uuid, integer, text, jsonb),
  private.set_plate_scan_vector_consent(boolean), private.save_plate_scan_vector(uuid, uuid, jsonb)
  to authenticated;

create function public.add_plate_scan_event(p_scan uuid, p_sequence integer, p_action text, p_item jsonb)
returns void language sql set search_path = ''
as $$ select private.add_plate_scan_event(p_scan, p_sequence, p_action, p_item); $$;

create function public.set_plate_scan_vector_consent(p_allow boolean)
returns uuid language sql set search_path = ''
as $$ select private.set_plate_scan_vector_consent(p_allow); $$;

create function public.save_plate_scan_vector(p_scan uuid, p_token uuid, p_vector jsonb)
returns void language sql set search_path = ''
as $$ select private.save_plate_scan_vector(p_scan, p_token, p_vector); $$;

revoke all on function public.add_plate_scan_event(uuid, integer, text, jsonb),
  public.set_plate_scan_vector_consent(boolean), public.save_plate_scan_vector(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.add_plate_scan_event(uuid, integer, text, jsonb),
  public.set_plate_scan_vector_consent(boolean), public.save_plate_scan_vector(uuid, uuid, jsonb)
  to authenticated;

-- Only the server passes the exact menu context and verified menu provenance.
create function public.link_plate_scan_meal(
  p_scan uuid, p_meal_id bigint, p_user uuid, p_menu text, p_date date, p_items jsonb
)
returns void language plpgsql set search_path = ''
as $$
begin
  perform 1
  from public.meals m
  join public.dining_halls h on h.id = m.dining_hall_id
  join public.plate_scans s on s.scan_uuid = p_scan
  where m.id = p_meal_id and m.user_id = p_user and s.user_id = p_user
    and m.deleted_at is null and m.eaten_on = p_date and s.served_on = p_date
    and s.dining_hall_slug = h.slug and s.meal = m.meal and s.menu_type_slug = p_menu
    and exists (select 1 from public.plate_rankings r where r.meal_id = m.id)
  for update of m;
  if not found then return; end if;

  insert into public.plate_scan_meals (scan_uuid, meal_id, selections)
  select p_scan, p_meal_id, jsonb_agg(jsonb_build_object(
    'foodId', d.nutrislice_food_id,
    'name', coalesce(p_items -> d.nutrislice_food_id::text ->> 'name', d.name),
    'station', p_items -> d.nutrislice_food_id::text ->> 'station'
  ) order by d.id)
  from public.meal_dishes md
  join public.dishes d on d.id = md.dish_id
  where md.meal_id = p_meal_id
  having count(*) > 0
  on conflict do nothing;
end;
$$;

revoke all on function public.link_plate_scan_meal(uuid, bigint, uuid, text, date, jsonb)
  from public, anon, authenticated;
grant execute on function public.link_plate_scan_meal(uuid, bigint, uuid, text, date, jsonb)
  to service_role;

create function private.purge_deleted_meal_scan()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.plate_scans s using public.plate_scan_meals l
  where l.meal_id = old.id and s.scan_uuid = l.scan_uuid;
  return old;
end;
$$;
revoke all on function private.purge_deleted_meal_scan() from public, anon, authenticated;

create trigger purge_soft_deleted_meal_scan after update of deleted_at on public.meals
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.purge_deleted_meal_scan();
create trigger purge_hard_deleted_meal_scan before delete on public.meals
  for each row execute function private.purge_deleted_meal_scan();

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'expire-plate-scans',
  '17 * * * *',
  $$delete from public.plate_scans where created_at <= now() - interval '90 days';$$
);
