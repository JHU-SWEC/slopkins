-- Which earned badges a user shows on their profile, in order (up to 10).
-- Null means they haven't picked yet: the profile shows their earned badges.
-- Badges themselves are computed in the app (features/badges), not stored.
alter table public.profiles
  add column featured_badges text[]
  check (cardinality(featured_badges) <= 10);

-- Users already update their own row (RLS policy); this opens just this column.
grant update (featured_badges) on public.profiles to authenticated;
