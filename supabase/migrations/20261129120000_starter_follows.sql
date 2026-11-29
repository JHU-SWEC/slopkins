-- Every user follows a few starter accounts so the feed isn't empty on first
-- sign-in. Users can unfollow them like anyone else.
--
-- Starters are stored by profile id (resolved from username once, here), so
-- they keep working if a starter later changes their username. To add or
-- remove one later, write a new migration that edits private.starter_follows.

create table private.starter_follows (
  profile_id uuid primary key references public.profiles (id) on delete cascade
);

-- Not exposed through the API (private schema); RLS on anyway, no policies.
alter table private.starter_follows enable row level security;
revoke all on private.starter_follows from public, anon, authenticated;

insert into private.starter_follows (profile_id)
select id
from public.profiles
where username in ('shawnw', 'kyleli75', 'mileszh05', 'amyang', 'jeli');

-- New users: create the profile, then follow every starter.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || left(replace(new.id::text, '-', ''), 12));

  insert into public.follows (follower_id, followee_id)
  select new.id, s.profile_id
  from private.starter_follows s
  where s.profile_id <> new.id
  on conflict do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- Existing users: follow every starter they don't already follow
-- (starters follow each other too). Dated to when the follower signed up, so
-- the starters' Activity isn't flooded with "started following you" today.
insert into public.follows (follower_id, followee_id, created_at)
select p.id, s.profile_id, p.created_at
from public.profiles p
cross join private.starter_follows s
where p.id <> s.profile_id
on conflict do nothing;
