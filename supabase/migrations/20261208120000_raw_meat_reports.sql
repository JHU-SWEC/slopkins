-- raw_meat_reports: a student says a dish they were served today had raw or
-- undercooked meat. Everyone sees the alerts (which hall, which dish, how many
-- reports) through get_raw_meat_alerts(), but never who reported.
--
-- Reports are written only by the server (features/dining/raw-meat/actions.ts),
-- after it re-fetches the hall's menu and confirms the dish was served there
-- that day. That's why authenticated users have no insert grant: the dish
-- name in a public alert always comes from the real menu, never from a user.

create table public.raw_meat_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  dining_hall_id bigint not null references public.dining_halls (id),
  -- The menu tab it was on (e.g. "ffc-lunch"), so alerts can say which meal.
  menu_type_slug text not null check (char_length(menu_type_slug) between 1 and 100),
  -- Nutrislice food id (negative for the BLC cafe and the student center).
  food_id bigint not null check (food_id <> 0),
  -- Copied from the menu at report time, so the alert reads the same all day.
  dish_name text not null check (char_length(dish_name) between 1 and 200),
  served_on date not null,
  created_at timestamptz not null default now(),
  -- One report per person per dish per day.
  unique (user_id, dining_hall_id, food_id, served_on)
);

-- Alerts are read by day (and hall); user_id is covered by the unique index.
create index raw_meat_reports_served_on_idx on public.raw_meat_reports (served_on, dining_hall_id);
create index raw_meat_reports_dining_hall_id_idx on public.raw_meat_reports (dining_hall_id);

alter table public.raw_meat_reports enable row level security;

revoke all on public.raw_meat_reports from anon, authenticated;
-- Read your own reports (to show "You reported this") and take one back.
grant select, delete on public.raw_meat_reports to authenticated;

create policy "users read their own raw meat reports" on public.raw_meat_reports
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users delete their own raw meat reports" on public.raw_meat_reports
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- The public side: one row per reported dish on a day, newest first, with no
-- reporter ids. Security definer so anyone can see counts without seeing rows.
create function public.get_raw_meat_alerts(p_on date)
returns table (
  hall_slug text,
  hall_name text,
  menu_type_slug text,
  food_id bigint,
  dish_name text,
  report_count integer,
  last_reported_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    h.slug,
    h.name,
    r.menu_type_slug,
    r.food_id,
    max(r.dish_name),
    count(*)::integer,
    max(r.created_at)
  from public.raw_meat_reports r
  join public.dining_halls h on h.id = r.dining_hall_id
  where r.served_on = p_on
  group by h.slug, h.name, r.menu_type_slug, r.food_id
  order by max(r.created_at) desc
  limit 100;
$$;

revoke execute on function public.get_raw_meat_alerts(date) from public;
grant execute on function public.get_raw_meat_alerts(date) to anon, authenticated;
