-- Plate presets: a named set of dishes you eat often ("Usual lunch"), saved
-- from your plate while logging and added back to a later plate in one tap.
-- Private: only you can read or change yours.
--
-- Each item keeps the Nutrislice food id it was saved with and the dish's
-- name. Nutrislice gives one dish new ids over time, so a later menu is
-- matched by id first, then by name (packages/core/src/presets/presets.ts).
-- Items aren't dishes rows: today's menu items may not be in dishes yet.

create table public.plate_presets (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  -- The hall it was saved at, to show where it's from. Null if that hall goes.
  dining_hall_id bigint references public.dining_halls (id) on delete set null,
  -- [{"food_id": 123, "name": "Butter Chicken"}, ...], in plate order.
  items jsonb not null check (
    jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 20
    and pg_column_size(items) <= 8192
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index plate_presets_user_id_created_at_idx on public.plate_presets (user_id, created_at);

alter table public.plate_presets enable row level security;

revoke all on public.plate_presets from anon, authenticated;
grant select, delete on public.plate_presets to authenticated;
grant insert (name, dining_hall_id, items) on public.plate_presets to authenticated;
grant update (name, items) on public.plate_presets to authenticated;

create policy "users read their own presets" on public.plate_presets
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "users add their own presets" on public.plate_presets
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "users change their own presets" on public.plate_presets
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "users delete their own presets" on public.plate_presets
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Up to 50 each, checked one save at a time per person so two at once can't
-- both see room for the last one. Also keeps updated_at current.
create function private.check_plate_preset()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('plate_presets:' || new.user_id::text, 0));
    if (select count(*) from public.plate_presets p where p.user_id = new.user_id) >= 50 then
      raise exception 'You can save up to 50 presets' using errcode = '54000';
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.check_plate_preset() from public, anon, authenticated;

create trigger plate_presets_check
  before insert or update on public.plate_presets
  for each row execute function private.check_plate_preset();
