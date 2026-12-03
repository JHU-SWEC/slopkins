-- dish_favorites: dishes you heart on a menu. On a day one of them is served,
-- you get a notification. There's no notifications table: the app builds it
-- from today's menus when your notifications load (see
-- features/auth-social/activity/queries.ts). Private: only you see yours.

create table public.dish_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  dish_id bigint not null references public.dishes (id),
  created_at timestamptz not null default now(),
  primary key (user_id, dish_id)
);

create index dish_favorites_dish_id_idx on public.dish_favorites (dish_id);

alter table public.dish_favorites enable row level security;

revoke all on public.dish_favorites from anon, authenticated;
-- Column-level insert so clients can't set the timestamp.
grant select, insert (user_id, dish_id), delete on public.dish_favorites to authenticated;

create policy "users read their own favorites" on public.dish_favorites
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users create their own favorites" on public.dish_favorites
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "users delete their own favorites" on public.dish_favorites
  for delete to authenticated
  using ((select auth.uid()) = user_id);
