-- An account stays invisible until its owner picks a username. Before, signup
-- created the profile as "user_<12 hex>" and followed the starter accounts
-- right away, so starters got "@user_… started following you" and the
-- placeholder showed up in search and follower lists.
--
-- Now:
-- * signup only creates the (hidden) profile;
-- * the starter follows happen when the placeholder is replaced by a real
--   username, from either /welcome or the edit-profile page;
-- * other people can't see a placeholder profile, and it can't follow anyone.

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || left(replace(new.id::text, '-', ''), 12));
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- Username picked: follow every starter. Dated now, so the starters'
-- notification shows the real username.
create function private.follow_starters_on_username()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.follows (follower_id, followee_id)
  select new.id, s.profile_id
  from private.starter_follows s
  where s.profile_id <> new.id
  on conflict do nothing;
  return new;
end;
$$;

revoke execute on function private.follow_starters_on_username() from public, anon, authenticated;

create trigger follow_starters_on_username
  after update of username on public.profiles for each row
  when (old.username ~ '^user_[0-9a-f]{12}$' and new.username !~ '^user_[0-9a-f]{12}$')
  execute function private.follow_starters_on_username();

-- Placeholder profiles are visible only to their owner. Both select policies
-- (from 20261208140000_blocks_and_reports) get the rule, since policies OR.
drop policy "profiles are readable by everyone" on public.profiles;
create policy "profiles with a username are readable by everyone" on public.profiles
  for select to anon
  using (username !~ '^user_[0-9a-f]{12}$');

drop policy "profiles are readable unless they blocked you" on public.profiles;
create policy "profiles are readable unless they blocked you" on public.profiles
  for select to authenticated
  using (
    not (id = any ((select private.blocked_me_ids())::uuid[]))
    and (username !~ '^user_[0-9a-f]{12}$' or (select auth.uid()) = id)
  );

-- No follows until you have a username.
drop policy "users follow as themselves" on public.follows;
create policy "users with a username follow as themselves" on public.follows
  for insert to authenticated
  with check (
    (select auth.uid()) = follower_id
    and exists (
      select 1 from public.profiles p
      where p.id = follower_id and p.username !~ '^user_[0-9a-f]{12}$'
    )
  );

-- Existing accounts that never picked a username: drop their follows (and
-- with them the "@user_… started following you" notifications). They get the
-- starter follows when they pick one.
delete from public.follows f
using public.profiles p
where p.id = f.follower_id and p.username ~ '^user_[0-9a-f]{12}$';
