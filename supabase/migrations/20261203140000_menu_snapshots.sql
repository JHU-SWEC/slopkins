-- Durable, versioned daily menus. Raw identity observations are stored once per date.
create schema if not exists private;
revoke all on schema private from public;

create table public.menu_snapshots (
  hall_slug text not null references public.dining_halls (slug),
  service_date date not null,
  payload_version integer not null check (payload_version > 0),
  source_week date not null,
  fetched_at timestamptz not null,
  tabs jsonb not null check (jsonb_typeof(tabs) = 'array' and pg_column_size(tabs) < 8388608),
  primary key (hall_slug, service_date, payload_version)
);
create index menu_snapshots_service_date_idx on public.menu_snapshots (service_date);
alter table public.menu_snapshots enable row level security;
revoke all on public.menu_snapshots from public, anon, authenticated, service_role;
grant select on public.menu_snapshots to service_role;

create table private.menu_snapshot_inputs (
  hall_slug text not null references public.dining_halls (slug),
  service_date date not null,
  fetched_at timestamptz not null,
  observations jsonb not null check (jsonb_typeof(observations) = 'array'),
  primary key (hall_slug, service_date)
);
create index menu_snapshot_inputs_service_date_idx on private.menu_snapshot_inputs (service_date);

create table private.menu_embedding_identities (
  food_id bigint not null,
  model text not null,
  prompt_version integer not null,
  name text not null,
  vector_key text not null,
  primary key (food_id, model, prompt_version)
);

create table private.dish_embedding_blocks (food_id bigint primary key);

create table public.dish_embedding_vectors (
  vector_key text primary key check (vector_key ~ '^[a-f0-9]{64}$'),
  embedding text not null check (length(embedding) = 684),
  scale real not null check (scale > 0 and scale <= 1),
  created_at timestamptz not null default now()
);
alter table public.dish_embedding_vectors enable row level security;
revoke all on public.dish_embedding_vectors from public, anon, authenticated, service_role;
grant select on public.dish_embedding_vectors to service_role;

alter table public.dish_embeddings add column vector_key text;
revoke insert, update, delete on public.dish_embeddings from public, anon, authenticated, service_role;
grant select on public.dish_embeddings to service_role;

-- Existing browser builds also go through this policy.
grant usage on schema private to authenticated;
create function private.menu_embedding_is_blocked(p_food_id bigint)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.dish_embedding_blocks where food_id = p_food_id); $$;
revoke all on function private.menu_embedding_is_blocked(bigint) from public, anon, authenticated;
grant execute on function private.menu_embedding_is_blocked(bigint) to authenticated;
drop policy "signed-in users read dish embeddings" on public.dish_embeddings;
create policy "signed-in users read eligible dish embeddings" on public.dish_embeddings
  for select to authenticated using (not private.menu_embedding_is_blocked(nutrislice_food_id));

-- Callers hold the publication/embedding lock before rebuilding effective identities.
create function private.refresh_menu_embedding_identities()
returns void language plpgsql set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  delete from private.menu_embedding_identities;
  with observations as materialized (
    select o.*
    from private.menu_snapshot_inputs i
    cross join lateral jsonb_to_recordset(i.observations) as o(
      food_id bigint, model text, prompt_version integer, name text, vector_key text
    )
    where i.service_date between v_today - 8 and v_today + 8
  ), conflicts as (
    select food_id from observations group by food_id having count(distinct name) > 1
    union
    select food_id from observations group by food_id, model, prompt_version having count(distinct vector_key) > 1
  ), blocked as (
    insert into private.dish_embedding_blocks (food_id)
    select food_id from conflicts
    on conflict do nothing
  )
  insert into private.menu_embedding_identities (food_id, model, prompt_version, name, vector_key)
  select food_id, model, prompt_version, min(name), min(vector_key)
  from observations o
  where not exists (select 1 from conflicts c where c.food_id = o.food_id)
  group by food_id, model, prompt_version;
end;
$$;
revoke all on function private.refresh_menu_embedding_identities() from public, anon, authenticated;

create function public.publish_menu_week(
  p_hall text, p_sunday date, p_fetched_at timestamptz, p_version integer, p_days jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(61203140000);

  if extract(dow from p_sunday) <> 0 or jsonb_array_length(p_days) <> 7 or (
    select count(distinct d.service_date) from jsonb_to_recordset(p_days) as d(service_date date)
    where d.service_date between p_sunday and p_sunday + 6
  ) <> 7 then
    raise exception 'Expected seven distinct dates in the requested hall-week';
  end if;

  insert into public.menu_snapshots (hall_slug, service_date, payload_version, source_week, fetched_at, tabs)
  select p_hall, d.service_date, p_version, p_sunday, p_fetched_at, d.tabs
  from jsonb_to_recordset(p_days) as d(service_date date, tabs jsonb)
  on conflict (hall_slug, service_date, payload_version) do update
    set source_week = excluded.source_week, fetched_at = excluded.fetched_at, tabs = excluded.tabs
    where public.menu_snapshots.fetched_at <= excluded.fetched_at;

  insert into private.menu_snapshot_inputs (hall_slug, service_date, fetched_at, observations)
  select p_hall, d.service_date, p_fetched_at, d.observations
  from jsonb_to_recordset(p_days) as d(service_date date, observations jsonb)
  on conflict (hall_slug, service_date) do update
    set fetched_at = excluded.fetched_at, observations = excluded.observations
    where private.menu_snapshot_inputs.fetched_at <= excluded.fetched_at;

  perform private.refresh_menu_embedding_identities();
end;
$$;

create function public.reconcile_menu_snapshots()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  perform pg_advisory_xact_lock(61203140000);
  delete from public.menu_snapshots where service_date < v_today - 30;
  delete from private.menu_snapshot_inputs where service_date < v_today - 30;
  perform private.refresh_menu_embedding_identities();
  return (select count(*) from private.dish_embedding_blocks);
end;
$$;

create function public.menu_embedding_targets(p_model text, p_prompt_version integer)
returns table(food_id bigint, name text, vector_key text)
language sql stable security definer set search_path = ''
as $$
  select t.food_id, t.name, t.vector_key from private.menu_embedding_identities t
  left join public.dish_embeddings e
    on (e.nutrislice_food_id, e.model, e.prompt_version) = (t.food_id, t.model, t.prompt_version)
  where t.model = p_model and t.prompt_version = p_prompt_version
    and (e.vector_key is distinct from t.vector_key or e.name is distinct from t.name
      or exists (select 1 from private.dish_embedding_blocks b where b.food_id = t.food_id))
  order by t.food_id;
$$;

create function public.write_menu_embeddings(p_vectors jsonb, p_lookups jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_written integer;
begin
  perform pg_advisory_xact_lock(61203140000);

  insert into public.dish_embedding_vectors (vector_key, embedding, scale)
  select v.vector_key, v.embedding, v.scale
  from jsonb_to_recordset(p_vectors) as v(vector_key text, embedding text, scale real)
  on conflict do nothing;

  insert into public.dish_embeddings
    (nutrislice_food_id, model, prompt_version, name, embedding, scale, vector_key, updated_at)
  select t.food_id, t.model, t.prompt_version, t.name, v.embedding, v.scale, t.vector_key, now()
  from jsonb_to_recordset(p_lookups) as x(
    food_id bigint, model text, prompt_version integer, name text, vector_key text
  )
  join private.menu_embedding_identities t using (food_id, model, prompt_version, name, vector_key)
  join public.dish_embedding_vectors v using (vector_key)
  on conflict (nutrislice_food_id, model, prompt_version) do update
    set name = excluded.name, embedding = excluded.embedding, scale = excluded.scale,
        vector_key = excluded.vector_key, updated_at = excluded.updated_at
    where (public.dish_embeddings.name, public.dish_embeddings.vector_key)
      is distinct from (excluded.name, excluded.vector_key);
  get diagnostics v_written = row_count;

  -- A blocked ID returns only when all currently published identities have verified lookups.
  delete from private.dish_embedding_blocks b
  where exists (select 1 from private.menu_embedding_identities t where t.food_id = b.food_id)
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

revoke all on function public.publish_menu_week(text, date, timestamptz, integer, jsonb),
  public.reconcile_menu_snapshots(), public.menu_embedding_targets(text, integer),
  public.write_menu_embeddings(jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.publish_menu_week(text, date, timestamptz, integer, jsonb),
  public.reconcile_menu_snapshots(), public.menu_embedding_targets(text, integer),
  public.write_menu_embeddings(jsonb, jsonb) to service_role;
