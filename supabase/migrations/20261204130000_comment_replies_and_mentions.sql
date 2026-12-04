-- Replies and @mentions in comments.
--
-- meal_comments.parent_id: the comment this one replies to. Threads are one
--   level deep, like Instagram: a reply to a reply hangs off the same
--   top-level comment (add_comment flattens it). Null for a top-level comment.
-- comment_mentions: who a comment @mentions, resolved from its body when it's
--   posted, so a renamed account doesn't lose or gain old mentions. Feeds the
--   "mentioned you" notification and the profile links in comment text.
-- add_comment(): the way to post a comment now. Checks the reply target and
--   records mentions in one call. The direct insert grant on meal_comments
--   stays, so an app still deployed from before this migration keeps working;
--   parent_id isn't in that grant, so direct inserts can only be top-level.

-- ============================================================
-- meal_comments.parent_id
-- ============================================================

alter table public.meal_comments
  add column parent_id bigint references public.meal_comments (id) on delete cascade;

create index meal_comments_parent_id_idx on public.meal_comments (parent_id) where parent_id is not null;

-- ============================================================
-- comment_mentions
-- ============================================================

create table public.comment_mentions (
  comment_id bigint not null references public.meal_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The comment's time, copied so notifications can sort and filter here.
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

create index comment_mentions_user_id_created_at_idx on public.comment_mentions (user_id, created_at desc);

alter table public.comment_mentions enable row level security;

revoke all on public.comment_mentions from anon, authenticated;
-- Readable like the comment itself: the mention is visible in its text anyway.
-- Written only by add_comment() (security definer); no insert grant.
grant select on public.comment_mentions to anon, authenticated;

-- The meal_comments select policy hides deleted comments and comments on
-- deleted posts, so this hides their mentions too.
create policy "mentions in visible comments are readable by everyone" on public.comment_mentions
  for select to anon, authenticated
  using (exists (select 1 from public.meal_comments c where c.id = comment_id));

-- ============================================================
-- add_comment
-- ============================================================

-- Post a comment as the signed-in user, optionally as a reply. Returns the new
-- comment's id. @username mentions of existing accounts (not yourself, at most
-- 10) are saved in comment_mentions.
create function public.add_comment(p_meal_id bigint, p_body text, p_parent_id bigint default null)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_body text := btrim(coalesce(p_body, ''));
  parent public.meal_comments;
  thread_id bigint;
  new_id bigint;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_body) not between 1 and 500 then
    raise exception 'Comments are 1 to 500 characters';
  end if;
  -- Security definer skips RLS, so check by hand what the policies would.
  if not exists (select 1 from public.meals m where m.id = p_meal_id and m.deleted_at is null) then
    raise exception 'Post not found';
  end if;

  if p_parent_id is not null then
    select * into parent
    from public.meal_comments c
    where c.id = p_parent_id and c.meal_id = p_meal_id and c.deleted_at is null;
    if not found then
      raise exception 'Comment not found';
    end if;
    -- One level deep: a reply to a reply joins its thread.
    thread_id := coalesce(parent.parent_id, parent.id);
  end if;

  insert into public.meal_comments (meal_id, user_id, body, parent_id)
  values (p_meal_id, me, v_body, thread_id)
  returning id into new_id;

  -- "@name" at the start or after anything that can't be part of a username,
  -- so emails (a@b.com) don't count. Usernames are ^[a-z0-9_]{3,20}$.
  insert into public.comment_mentions (comment_id, user_id)
  select new_id, p.id
  from (
    select distinct lower(hit.parts[2]) as username
    from regexp_matches(v_body, '(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,20})(?![A-Za-z0-9_])', 'g') as hit(parts)
  ) named
  join public.profiles p on p.username = named.username
  where p.id <> me
  limit 10;

  return new_id;
end;
$$;

revoke all on function public.add_comment(bigint, text, bigint) from public, anon;
grant execute on function public.add_comment(bigint, text, bigint) to authenticated;

-- ============================================================
-- get_posts: comments gain parentId and mentions
-- ============================================================

-- Unchanged from 20261203130000_plate_title_sources.sql except each comment's
-- 'parentId' and 'mentions' (usernames it @mentions, for links in its text).
create or replace function public.get_posts(p_author_ids uuid[], p_limit int default 30, p_meal_ids bigint[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  page as (
    select m.id, m.user_id, m.dining_hall_id, m.meal, m.photo_path, m.photo_deleted_at, m.caption, m.created_at, m.plate_title_sources
    from public.meals m
    where (p_author_ids is null or m.user_id = any (p_author_ids))
      and (p_meal_ids is null or m.id = any (p_meal_ids))
    order by m.created_at desc
    limit least(greatest(p_limit, 1), 100)
  ),
  saves as (
    select s.meal_id, s.saves from public.meal_save_counts(array(select id from page)) s
  )
  select jsonb_build_object(
    'viewer', (
      select jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
      from public.profiles p, me where p.id = me.id
    ),
    'posts', coalesce((
      select jsonb_agg(t.post order by t.created_at desc)
      from (
        select pg.created_at, jsonb_build_object(
          'id', pg.id,
          'at', pg.created_at,
          'person', jsonb_build_object('id', author.id, 'username', author.username, 'display_name', author.display_name, 'avatar_url', author.avatar_url),
          'hall', (select jsonb_build_object('slug', h.slug, 'name', h.name) from public.dining_halls h where h.id = pg.dining_hall_id),
          'meal', pg.meal,
          -- A removed photo stays in storage but isn't shown.
          'photoPath', case when pg.photo_deleted_at is null then pg.photo_path end,
          'caption', pg.caption,
          'dishes', coalesce((
            select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'source', pg.plate_title_sources -> d.id::text))
            from public.meal_dishes md join public.dishes d on d.id = md.dish_id
            where md.meal_id = pg.id
          ), '[]'::jsonb),
          -- The poster's score for the plate, and its spot on their list:
          -- 1 + how many of their visible plates sort ahead of it (higher
          -- score, or the same score and an older meal id).
          'ranking', (
            select jsonb_build_object(
              'score', pr.score,
              'sentiment', pr.sentiment,
              'comment', pr.comment,
              'rank', 1 + (
                select count(*)
                from public.plate_rankings o
                join public.meals om on om.id = o.meal_id
                where o.user_id = pr.user_id
                  and (o.score > pr.score or (o.score = pr.score and o.meal_id < pr.meal_id))
              )
            )
            from public.plate_rankings pr where pr.meal_id = pg.id
          ),
          'likes', (select count(*) from public.meal_likes l where l.meal_id = pg.id),
          'likedByMe', exists (select 1 from public.meal_likes l, me where l.meal_id = pg.id and l.user_id = me.id),
          'saves', coalesce((select s.saves from saves s where s.meal_id = pg.id), 0),
          'savedByMe', exists (select 1 from public.saved_plates sp, me where sp.meal_id = pg.id and sp.user_id = me.id),
          -- Oldest first.
          'comments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', c.id,
              'at', c.created_at,
              'body', c.body,
              'parentId', c.parent_id,
              'mentions', coalesce((
                select jsonb_agg(mp.username)
                from public.comment_mentions cm join public.profiles mp on mp.id = cm.user_id
                where cm.comment_id = c.id
              ), '[]'::jsonb),
              'person', jsonb_build_object('id', cp.id, 'username', cp.username, 'display_name', cp.display_name, 'avatar_url', cp.avatar_url),
              'likes', (select count(*) from public.comment_likes cl where cl.comment_id = c.id),
              'likedByMe', exists (select 1 from public.comment_likes cl, me where cl.comment_id = c.id and cl.user_id = me.id)
            ) order by c.created_at)
            from public.meal_comments c
            join public.profiles cp on cp.id = c.user_id
            where c.meal_id = pg.id
          ), '[]'::jsonb)
        ) as post
        from page pg
        join public.profiles author on author.id = pg.user_id
      ) t
    ), '[]'::jsonb)
  );
$$;
