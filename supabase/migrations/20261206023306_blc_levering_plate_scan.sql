create table private.fixed_menu_publications (
  hall_slug text primary key references public.dining_halls (slug) check (hall_slug = 'blc'),
  fetched_at timestamptz not null check (isfinite(fetched_at)),
  payload jsonb not null
);

create table private.fixed_menu_observations (
  hall_slug text not null references private.fixed_menu_publications (hall_slug) on delete cascade,
  food_id bigint not null check (food_id between -9007199254740991 and -1),
  model text not null check (model <> ''),
  prompt_version integer not null check (prompt_version > 0),
  name text not null check (btrim(name) <> ''),
  vector_key text not null check (vector_key ~ '^[a-f0-9]{64}$'),
  tab text not null check (tab in ('blc-food', 'blc-snacks', 'blc-drinks')),
  station text not null check (btrim(station) <> ''),
  primary key (hall_slug, food_id, model, prompt_version, name, vector_key, tab, station)
);

alter table private.fixed_menu_publications enable row level security;
alter table private.fixed_menu_observations enable row level security;
revoke all on private.fixed_menu_publications, private.fixed_menu_observations
  from public, anon, authenticated, service_role;

create or replace function private.refresh_menu_embedding_identities()
returns void language plpgsql set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  delete from private.menu_embedding_identities where food_id is not null;
  with observations as materialized (
    select o.food_id, o.model, o.prompt_version, o.name, o.vector_key
    from private.menu_snapshot_inputs i
    cross join lateral jsonb_to_recordset(i.observations) as o(
      food_id bigint, model text, prompt_version integer, name text, vector_key text
    )
    where i.service_date between v_today - 8 and v_today + 8
    union
    select o.food_id, o.model, o.prompt_version, o.name, o.vector_key
    from private.fixed_menu_observations o
    join private.fixed_menu_publications p using (hall_slug)
    where p.fetched_at > statement_timestamp() - interval '24 hours'
  ), conflicts as (
    select food_id from observations group by food_id having count(distinct name) > 1
    union
    select food_id from observations group by food_id, model, prompt_version having count(distinct vector_key) > 1
  ), blocked as (
    insert into private.dish_embedding_blocks (food_id)
    select food_id from conflicts on conflict do nothing
  )
  insert into private.menu_embedding_identities (food_id, model, prompt_version, name, vector_key)
  select food_id, model, prompt_version, min(name), min(vector_key)
  from observations o
  where not exists (select 1 from conflicts c where c.food_id = o.food_id)
  group by food_id, model, prompt_version;
end;
$$;

create function public.publish_fixed_menu(p_hall text, p_fetched_at timestamptz, p_items jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  previous private.fixed_menu_publications%rowtype;
begin
  perform pg_advisory_xact_lock(61203140000);
  if p_hall is distinct from 'blc' or p_fetched_at is null or not isfinite(p_fetched_at)
    or p_fetched_at > clock_timestamp() + interval '1 minute'
    or jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items) > 1048576 then
    raise exception 'Invalid BLC catalog publication';
  end if;

  select * into previous from private.fixed_menu_publications where hall_slug = p_hall;
  if found then
    if p_fetched_at < previous.fetched_at then return false; end if;
    if p_fetched_at = previous.fetched_at then
      if previous.payload = p_items then return true; end if;
      raise exception 'Conflicting BLC publication timestamp';
    end if;
  end if;

  insert into private.fixed_menu_publications (hall_slug, fetched_at, payload)
  values (p_hall, p_fetched_at, p_items)
  on conflict (hall_slug) do update set fetched_at = excluded.fetched_at, payload = excluded.payload;
  delete from private.fixed_menu_observations where hall_slug = p_hall;
  insert into private.fixed_menu_observations (hall_slug, food_id, model, prompt_version, name, vector_key, tab, station)
  select distinct p_hall, o.food_id, o.model, o.prompt_version, o.name, o.vector_key, o.tab, o.station
  from jsonb_to_recordset(p_items) as o(
    food_id bigint, model text, prompt_version integer, name text, vector_key text, tab text, station text
  );
  perform private.refresh_menu_embedding_identities();
  return true;
end;
$$;

create function private.fixed_menu_embedding_matches(
  p_food_id bigint, p_model text, p_prompt_version integer, p_name text, p_vector_key text, p_as_of timestamptz
)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from private.fixed_menu_observations o
    join private.fixed_menu_publications p using (hall_slug)
    where o.hall_slug = 'blc' and o.food_id = p_food_id and o.model = p_model
      and o.prompt_version = p_prompt_version and o.name = p_name and o.vector_key = p_vector_key
      and p.fetched_at > p_as_of - interval '24 hours'
  );
$$;
revoke all on function private.fixed_menu_embedding_matches(bigint, text, integer, text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.fixed_menu_embedding_matches(bigint, text, integer, text, text, timestamptz)
  to authenticated;

drop policy "signed-in users read eligible dish embeddings" on public.dish_embeddings;
create policy "signed-in users read eligible dish embeddings" on public.dish_embeddings
  for select to authenticated using (
    not private.menu_embedding_is_blocked(nutrislice_food_id)
    and (nutrislice_food_id > 0 or private.fixed_menu_embedding_matches(
      nutrislice_food_id, model, prompt_version, name, vector_key, statement_timestamp()
    ))
  );

create function public.menu_embedding_targets_page(
  p_model text, p_prompt_version integer, p_after bigint default null, p_limit integer default 500
)
returns table(food_id bigint, name text, vector_key text)
language sql stable security definer set search_path = ''
as $$
  select t.food_id, t.name, t.vector_key
  from private.menu_embedding_identities t
  left join public.dish_embeddings e
    on (e.nutrislice_food_id, e.model, e.prompt_version) = (t.food_id, t.model, t.prompt_version)
  where t.model = p_model and t.prompt_version = p_prompt_version
    and (p_after is null or t.food_id > p_after)
    and (t.food_id > 0 or exists (
      select 1 from private.fixed_menu_publications p where p.hall_slug = 'blc'
        and p.fetched_at > statement_timestamp() - interval '24 hours'
    ))
    and (e.vector_key is distinct from t.vector_key or e.name is distinct from t.name
      or exists (select 1 from private.dish_embedding_blocks b where b.food_id = t.food_id))
  order by t.food_id limit greatest(1, least(p_limit, 500));
$$;

create or replace function public.write_menu_embeddings(p_vectors jsonb, p_lookups jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_written integer;
  v_blc_fresh boolean;
begin
  perform pg_advisory_xact_lock(61203140000);
  select exists (
    select 1 from private.fixed_menu_publications where hall_slug = 'blc'
      and fetched_at > clock_timestamp() - interval '24 hours'
  ) into v_blc_fresh;
  insert into public.dish_embedding_vectors (vector_key, embedding, scale)
  select v.vector_key, v.embedding, v.scale
  from jsonb_to_recordset(p_vectors) as v(vector_key text, embedding text, scale real)
  on conflict do nothing;

  insert into public.dish_embeddings
    (nutrislice_food_id, model, prompt_version, name, embedding, scale, vector_key, updated_at)
  select t.food_id, t.model, t.prompt_version, t.name, v.embedding, v.scale, t.vector_key, now()
  from jsonb_to_recordset(p_lookups) as x(food_id bigint, model text, prompt_version integer, name text, vector_key text)
  join private.menu_embedding_identities t using (food_id, model, prompt_version, name, vector_key)
  join public.dish_embedding_vectors v using (vector_key)
  where t.food_id > 0 or v_blc_fresh
  on conflict (nutrislice_food_id, model, prompt_version) do update
    set name = excluded.name, embedding = excluded.embedding, scale = excluded.scale,
        vector_key = excluded.vector_key, updated_at = excluded.updated_at
    where (public.dish_embeddings.name, public.dish_embeddings.vector_key)
      is distinct from (excluded.name, excluded.vector_key);
  get diagnostics v_written = row_count;

  delete from private.dish_embedding_blocks b
  where (b.food_id > 0 or v_blc_fresh)
    and exists (select 1 from private.menu_embedding_identities t where t.food_id = b.food_id)
    and not exists (
      select 1 from private.menu_embedding_identities t
      left join public.dish_embeddings e
        on (e.nutrislice_food_id, e.model, e.prompt_version) = (t.food_id, t.model, t.prompt_version)
      where t.food_id = b.food_id
        and (e.vector_key is distinct from t.vector_key or e.name is distinct from t.name)
    );
  return v_written;
end;
$$;

alter table public.plate_scans alter column meal drop not null, add constraint plate_scans_meal_scope check (
  case dining_hall_slug
    when 'blc' then meal is null and menu_type_slug is not null and menu_type_slug in ('blc-food', 'blc-snacks', 'blc-drinks')
    when 'levering' then meal is null and menu_type_slug is not null and menu_type_slug in (
      'butterfly', 'mosaic-global-kitchen', 'red-lantern-kitchen', 'tossed-kitchen')
    else meal is not null
  end
) not valid;
alter table public.plate_scans validate constraint plate_scans_meal_scope;
alter policy "users log their own scans" on public.plate_scans
  with check ((select auth.uid()) = user_id and dining_hall_slug in ('ffc', 'nolans', 'blc', 'levering'));

create function private.fixed_menu_selection_status(p_menu text, p_items jsonb, p_as_of timestamptz)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when not exists (select 1 from private.fixed_menu_publications where hall_slug = 'blc'
      and fetched_at > p_as_of - interval '24 hours') then 'stale_catalog'
    when exists (
      select 1 from jsonb_each(p_items) as item(food_id, info)
      where not exists (
        select 1 from private.fixed_menu_observations o where o.hall_slug = 'blc'
          and o.food_id = item.food_id::bigint and o.tab = p_menu
          and o.name = item.info ->> 'exactName' and o.station = item.info ->> 'station'
      ) or exists (
        select 1 from private.fixed_menu_observations o where o.hall_slug = 'blc'
          and o.food_id = item.food_id::bigint and o.name <> item.info ->> 'exactName'
      )
    ) then 'catalog_mismatch'
    else 'match'
  end;
$$;
grant usage on schema private to service_role;
revoke all on function private.fixed_menu_selection_status(text, jsonb, timestamptz) from public, anon, authenticated, service_role;
grant execute on function private.fixed_menu_selection_status(text, jsonb, timestamptz) to service_role;

create function public.link_plate_scan_meal_v2(
  p_scan uuid, p_meal_id bigint, p_user uuid, p_menu text, p_date date, p_items jsonb
)
returns text language plpgsql set search_path = ''
as $$
declare
  v_hall text;
  v_status text;
  v_keys text[];
  v_expected text[];
begin
  select dining_hall_slug into v_hall from public.plate_scans where scan_uuid = p_scan and user_id = p_user;
  if v_hall is null or v_hall not in ('blc', 'levering') or jsonb_typeof(p_items) is distinct from 'object' then
    return 'invalid_scope';
  end if;
  if v_hall = 'blc' and not pg_try_advisory_xact_lock(61203140000) then return 'catalog_busy'; end if;

  perform 1 from public.meals m
  join public.dining_halls h on h.id = m.dining_hall_id
  join public.plate_scans s on s.scan_uuid = p_scan
  where m.id = p_meal_id and m.user_id = p_user and s.user_id = p_user
    and m.deleted_at is null and m.eaten_on = p_date and s.served_on = p_date
    and s.dining_hall_slug = h.slug and s.meal is not distinct from m.meal and s.menu_type_slug = p_menu
    and exists (select 1 from public.plate_rankings r where r.meal_id = m.id)
  for update of m;
  if not found then return 'invalid_scope'; end if;
  if exists (select 1 from public.plate_scan_meals where scan_uuid = p_scan and meal_id = p_meal_id) then
    return 'already_linked';
  end if;

  select array_agg(key order by key) into v_keys from jsonb_object_keys(p_items) as k(key);
  select array_agg(d.nutrislice_food_id::text order by d.nutrislice_food_id::text) into v_expected
  from public.meal_dishes md join public.dishes d on d.id = md.dish_id
  where md.meal_id = p_meal_id;
  if v_keys is null or v_keys is distinct from v_expected or exists (
    select 1 from jsonb_each(p_items) as item(food_id, info)
    where coalesce(info ->> 'exactName', '') = '' or info ->> 'name' is null or info ->> 'station' is null
  ) then return 'items_mismatch'; end if;
  if v_hall = 'blc' then
    v_status := private.fixed_menu_selection_status(p_menu, p_items, clock_timestamp());
    if v_status <> 'match' then return v_status; end if;
  end if;

  insert into public.plate_scan_meals (scan_uuid, meal_id, selections)
  select p_scan, p_meal_id, jsonb_agg(jsonb_build_object(
    'foodId', food_id::bigint, 'name', info ->> 'name', 'station', info ->> 'station'
  ) order by food_id::bigint)
  from jsonb_each(p_items) as item(food_id, info)
  on conflict do nothing;
  if found then return 'linked'; end if;
  return 'conflicting_link';
end;
$$;

revoke all on function public.publish_fixed_menu(text, timestamptz, jsonb),
  public.menu_embedding_targets_page(text, integer, bigint, integer),
  public.link_plate_scan_meal_v2(uuid, bigint, uuid, text, date, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.publish_fixed_menu(text, timestamptz, jsonb),
  public.menu_embedding_targets_page(text, integer, bigint, integer),
  public.link_plate_scan_meal_v2(uuid, bigint, uuid, text, date, jsonb) to service_role;
