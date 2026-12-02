-- Plate scanner (docs/food-recognition-plan.md, Phase 1).
--
-- dish_embeddings: CLIP text embeddings of dish names. Written every few hours
--   by the embed-dishes GitHub Actions job with the secret key; signed-in
--   users read them when they scan a plate. Keyed by Nutrislice food id, not
--   a foreign key to dishes, so ranking tables are never touched.
-- plate_scans: which suggestion chips a scan showed (no photo). Compared later
--   with the meal the user logged, to see how often the suggestions were right.
--   Insert-only for users; read through the SQL editor.

-- ============================================================
-- dish_embeddings
-- ============================================================

create table public.dish_embeddings (
  nutrislice_food_id bigint not null,
  model text not null,              -- MODEL in features/plate-scan/model.ts
  prompt_version int not null,      -- PROMPT_VERSION in features/plate-scan/prompts.ts
  name text not null,               -- the name it was embedded from
  embedding text not null,          -- base64 of 512 int8 values
  scale real not null,              -- int8 value * scale = vector component
  updated_at timestamptz not null default now(),
  primary key (nutrislice_food_id, model, prompt_version)
);

alter table public.dish_embeddings enable row level security;

revoke all on public.dish_embeddings from anon, authenticated;
grant select on public.dish_embeddings to authenticated;

create policy "signed-in users read dish embeddings" on public.dish_embeddings
  for select to authenticated
  using (true);

-- ============================================================
-- plate_scans
-- ============================================================

create table public.plate_scans (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  dining_hall_slug text not null references public.dining_halls (slug),
  meal public.meal_type not null,
  served_on date not null default (now() at time zone 'America/New_York')::date,
  model text not null,
  prompt_version int not null,
  -- The chips shown, best first: [{ "kind": "dish" | "station", "ids": [...] }].
  chips jsonb not null check (jsonb_typeof(chips) = 'array' and pg_column_size(chips) < 8192),
  created_at timestamptz not null default now()
);

create index plate_scans_user_id_served_on_idx on public.plate_scans (user_id, served_on);

alter table public.plate_scans enable row level security;

revoke all on public.plate_scans from anon, authenticated;
grant insert (dining_hall_slug, meal, model, prompt_version, chips) on public.plate_scans to authenticated;

create policy "users log their own scans" on public.plate_scans
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
