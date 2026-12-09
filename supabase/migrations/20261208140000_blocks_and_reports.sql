-- Safety tools: blocking people and reporting posts, comments and profiles.
--
-- user_blocks: who blocked whom. Blocking unfollows both ways. While signed in,
--   neither person sees the other's posts, comments, likes, tags, mentions,
--   rankings, saved plates or follows, and the blocked person can't follow
--   or comment on the blocker. The blocked person can't see the blocker's
--   profile at all; the blocker still can (to unblock). Signed-out visitors
--   are unaffected, since everything they see is public anyway.
-- content_reports: reports for the team to review (the app also emails them).
--   Only the server reads them. Whatever you report disappears for you.
--
-- How the hiding works: every read RPC that shows people's content is
-- security invoker, so the select policies below apply to all of them. Each
-- table's old "readable by everyone" policy is split in two: anon keeps the
-- old rule, and authenticated gets the same rule plus the block and report
-- filters. The filters read small id arrays through (select private.…()),
-- so Postgres computes them once per query, not once per row.

-- ============================================================
-- user_blocks
-- ============================================================
create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_id_idx on public.user_blocks (blocked_id, blocker_id);

alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
-- You can list who you blocked, never who blocked you. Changes go through
-- block_user / unblock_user.
grant select on public.user_blocks to authenticated;
create policy "users see the people they blocked" on public.user_blocks
  for select to authenticated
  using ((select auth.uid()) = blocker_id);

-- ============================================================
-- content_reports
-- ============================================================
create table public.content_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  meal_id bigint references public.meals (id) on delete cascade,
  comment_id bigint references public.meal_comments (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'other')),
  details text check (char_length(details) <= 500),
  -- For the team: set to 'resolved' (or 'dismissed') once handled.
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  check (num_nonnulls(meal_id, comment_id, profile_id) = 1)
);
-- One report per person per thing.
create unique index content_reports_meal_once on public.content_reports (reporter_id, meal_id) where meal_id is not null;
create unique index content_reports_comment_once on public.content_reports (reporter_id, comment_id) where comment_id is not null;
create unique index content_reports_profile_once on public.content_reports (reporter_id, profile_id) where profile_id is not null;
create index content_reports_open_idx on public.content_reports (created_at desc) where status = 'open';
create index content_reports_reporter_idx on public.content_reports (reporter_id, created_at);

alter table public.content_reports enable row level security;
-- No grants: users report through report_content, and the team reads them in
-- the Supabase dashboard (or the server, with the secret key).
revoke all on public.content_reports from anon, authenticated;

-- ============================================================
-- Helpers (private: not reachable through the API)
-- ============================================================
-- Everyone you blocked or who blocked you.
create function private.blocked_user_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(other), '{}')
  from (
    select blocked_id as other from public.user_blocks where blocker_id = (select auth.uid())
    union
    select blocker_id from public.user_blocks where blocked_id = (select auth.uid())
  ) s;
$$;

-- Only the people who blocked you (their profiles are hidden from you).
create function private.blocked_me_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(blocker_id), '{}')
  from public.user_blocks
  where blocked_id = (select auth.uid());
$$;

create function private.reported_meal_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(meal_id), '{}')
  from public.content_reports
  where reporter_id = (select auth.uid()) and meal_id is not null;
$$;

create function private.reported_comment_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(comment_id), '{}')
  from public.content_reports
  where reporter_id = (select auth.uid()) and comment_id is not null;
$$;

-- Whether two people have a block between them, either way.
create function private.blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

revoke all on function private.blocked_user_ids() from public;
revoke all on function private.blocked_me_ids() from public;
revoke all on function private.reported_meal_ids() from public;
revoke all on function private.reported_comment_ids() from public;
revoke all on function private.blocked_between(uuid, uuid) from public;
grant execute on function private.blocked_user_ids() to authenticated;
grant execute on function private.blocked_me_ids() to authenticated;
grant execute on function private.reported_meal_ids() to authenticated;
grant execute on function private.reported_comment_ids() to authenticated;

-- ============================================================
-- Read policies: anon unchanged, authenticated filtered
-- ============================================================
drop policy "meals are readable by everyone" on public.meals;
create policy "meals are readable by everyone" on public.meals
  for select to anon
  using (deleted_at is null);
create policy "meals are readable unless blocked or reported" on public.meals
  for select to authenticated
  using (
    deleted_at is null
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
    and not (id = any ((select private.reported_meal_ids())::bigint[]))
  );

drop policy "comments on visible meals are readable by everyone" on public.meal_comments;
create policy "comments on visible meals are readable by everyone" on public.meal_comments
  for select to anon
  using (deleted_at is null and exists (select 1 from public.meals m where m.id = meal_id));
create policy "comments are readable unless blocked or reported" on public.meal_comments
  for select to authenticated
  using (
    deleted_at is null
    and exists (select 1 from public.meals m where m.id = meal_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
    and not (id = any ((select private.reported_comment_ids())::bigint[]))
  );

drop policy "likes on visible meals are readable by everyone" on public.meal_likes;
create policy "likes on visible meals are readable by everyone" on public.meal_likes
  for select to anon
  using (exists (select 1 from public.meals m where m.id = meal_id));
create policy "likes are readable unless blocked" on public.meal_likes
  for select to authenticated
  using (
    exists (select 1 from public.meals m where m.id = meal_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
  );

drop policy "likes on visible comments are readable by everyone" on public.comment_likes;
create policy "likes on visible comments are readable by everyone" on public.comment_likes
  for select to anon
  using (exists (select 1 from public.meal_comments c where c.id = comment_id));
create policy "comment likes are readable unless blocked" on public.comment_likes
  for select to authenticated
  using (
    exists (select 1 from public.meal_comments c where c.id = comment_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
  );

drop policy "follows are readable by everyone" on public.follows;
create policy "follows are readable by everyone" on public.follows
  for select to anon
  using (true);
create policy "follows are readable unless blocked" on public.follows
  for select to authenticated
  using (
    not (follower_id = any ((select private.blocked_user_ids())::uuid[]))
    and not (followee_id = any ((select private.blocked_user_ids())::uuid[]))
  );

drop policy "tags on visible meals are readable by everyone" on public.meal_tags;
create policy "tags on visible meals are readable by everyone" on public.meal_tags
  for select to anon
  using (exists (select 1 from public.meals m where m.id = meal_id));
create policy "tags are readable unless blocked" on public.meal_tags
  for select to authenticated
  using (
    exists (select 1 from public.meals m where m.id = meal_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
  );

drop policy "mentions in visible comments are readable by everyone" on public.comment_mentions;
create policy "mentions in visible comments are readable by everyone" on public.comment_mentions
  for select to anon
  using (exists (select 1 from public.meal_comments c where c.id = comment_id));
create policy "mentions are readable unless blocked" on public.comment_mentions
  for select to authenticated
  using (
    exists (select 1 from public.meal_comments c where c.id = comment_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
  );

drop policy "saved plates are readable by everyone" on public.saved_plates;
create policy "saved plates are readable by everyone" on public.saved_plates
  for select to anon
  using (true);
create policy "saved plates are readable unless blocked" on public.saved_plates
  for select to authenticated
  using (not (user_id = any ((select private.blocked_user_ids())::uuid[])));

drop policy "plate rankings are readable by everyone" on public.plate_rankings;
create policy "plate rankings are readable by everyone" on public.plate_rankings
  for select to anon
  using (true);
create policy "plate rankings are readable unless blocked" on public.plate_rankings
  for select to authenticated
  using (not (user_id = any ((select private.blocked_user_ids())::uuid[])));

-- The person you blocked can't see your profile. You still see theirs, so
-- you can unblock them from it.
drop policy "profiles are readable by everyone" on public.profiles;
create policy "profiles are readable by everyone" on public.profiles
  for select to anon
  using (true);
create policy "profiles are readable unless they blocked you" on public.profiles
  for select to authenticated
  using (not (id = any ((select private.blocked_me_ids())::uuid[])));

-- ============================================================
-- No following or commenting across a block
-- ============================================================
-- Triggers rather than policies, so they also cover add_comment (security
-- definer) and anything else that writes these tables.
create function private.prevent_blocked_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.blocked_between(new.follower_id, new.followee_id) then
    raise exception 'You can''t follow this person.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger follows_not_blocked
  before insert on public.follows
  for each row execute function private.prevent_blocked_follow();

create function private.prevent_blocked_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  parent_author uuid;
begin
  select m.user_id into owner_id from public.meals m where m.id = new.meal_id;
  if new.parent_id is not null then
    select c.user_id into parent_author from public.meal_comments c where c.id = new.parent_id;
  end if;
  if private.blocked_between(new.user_id, owner_id)
    or (parent_author is not null and private.blocked_between(new.user_id, parent_author)) then
    raise exception 'You can''t comment here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger meal_comments_not_blocked
  before insert on public.meal_comments
  for each row execute function private.prevent_blocked_comment();

-- ============================================================
-- block_user / unblock_user
-- ============================================================
create function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if p_user is null or p_user = me or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'That person couldn''t be found.' using errcode = '22023';
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (me, p_user)
    on conflict do nothing;
  -- Unfollow both ways.
  delete from public.follows
    where (follower_id = me and followee_id = p_user)
       or (follower_id = p_user and followee_id = me);
end;
$$;

create function public.unblock_user(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.user_blocks
  where blocker_id = (select auth.uid()) and blocked_id = p_user;
$$;

revoke all on function public.block_user(uuid) from public, anon;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;

-- ============================================================
-- report_content
-- ============================================================
-- Exactly one of p_meal_id, p_comment_id, p_profile_id. Returns the report's
-- id, and whether it's new (the server emails the team only for new ones).
create function public.report_content(
  p_reason text,
  p_details text default null,
  p_meal_id bigint default null,
  p_comment_id bigint default null,
  p_profile_id uuid default null
)
returns table (report_id bigint, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target_owner uuid;
  new_id bigint;
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if num_nonnulls(p_meal_id, p_comment_id, p_profile_id) <> 1 then
    raise exception 'Pick one thing to report.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'other') then
    raise exception 'Pick a reason.' using errcode = '22023';
  end if;

  if p_meal_id is not null then
    select user_id into target_owner from public.meals where id = p_meal_id and deleted_at is null;
  elsif p_comment_id is not null then
    select user_id into target_owner from public.meal_comments where id = p_comment_id and deleted_at is null;
  else
    select id into target_owner from public.profiles where id = p_profile_id;
  end if;
  if target_owner is null then
    raise exception 'That couldn''t be found. It may have been deleted.' using errcode = '22023';
  end if;
  if target_owner = me then
    raise exception 'You can''t report your own posts.' using errcode = '22023';
  end if;

  -- Keeps one account from flooding the team's inbox.
  if (select count(*) from public.content_reports
      where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Try again tomorrow.' using errcode = '54000';
  end if;

  insert into public.content_reports (reporter_id, meal_id, comment_id, profile_id, reason, details)
    values (me, p_meal_id, p_comment_id, p_profile_id, p_reason, nullif(btrim(p_details), ''))
    on conflict do nothing
    returning id into new_id;

  if new_id is not null then
    return query select new_id, true;
  else
    return query
      select r.id, false from public.content_reports r
      where r.reporter_id = me
        and r.meal_id is not distinct from p_meal_id
        and r.comment_id is not distinct from p_comment_id
        and r.profile_id is not distinct from p_profile_id;
  end if;
end;
$$;

revoke all on function public.report_content(text, text, bigint, bigint, uuid) from public, anon;
grant execute on function public.report_content(text, text, bigint, bigint, uuid) to authenticated;
