-- Tag friends on a post: who you ate with. The post says "with Sam and Alex",
-- and each tagged person gets a "tagged you" notification.
--
-- meal_tags: one row per tagged person. The poster adds and removes tags (at
--   most 10, never themselves): through log_meal when posting, and
--   set_meal_tags from Edit post. A tagged person can't remove themselves.
-- log_meal: takes p_tagged, so the meal and its tags save together.
-- posts_page: each post carries 'tagged' (feed, profile posts, post page).
-- activity_events: a 'tag' notification for each post you're tagged in.

-- ============================================================
-- meal_tags
-- ============================================================

create table public.meal_tags (
  meal_id bigint not null references public.meals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meal_id, user_id)
);

-- "Posts you're tagged in", for notifications.
create index meal_tags_user_id_created_at_idx on public.meal_tags (user_id, created_at desc);

alter table public.meal_tags enable row level security;

revoke all on public.meal_tags from anon, authenticated;
grant select on public.meal_tags to anon, authenticated;
grant insert, delete on public.meal_tags to authenticated;

-- The meals select policy hides deleted meals, so this hides their tags too.
create policy "tags on visible meals are readable by everyone" on public.meal_tags
  for select to anon, authenticated
  using (exists (select 1 from public.meals m where m.id = meal_id));

create policy "posters tag others on their own meals" on public.meal_tags
  for insert to authenticated
  with check (
    user_id <> (select auth.uid())
    and exists (
      select 1 from public.meals m
      where m.id = meal_id and m.user_id = (select auth.uid()) and m.deleted_at is null
    )
  );

create policy "posters untag people from their own meals" on public.meal_tags
  for delete to authenticated
  using (exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid())));

-- ============================================================
-- log_meal: same as 20261204230000_log_past_meals.sql, plus p_tagged
-- ============================================================

drop function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date);

create function public.log_meal(
  p_dining_hall_id bigint,
  p_meal public.meal_type,
  p_dish_ids bigint[],
  p_rank boolean default true,
  p_photo_path text default null,
  p_caption text default null,
  p_eaten_on date default null,
  p_tagged uuid[] default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_meal_id bigint;
  v_today date := (now() at time zone 'America/New_York')::date;
  v_eaten_on date := coalesce(p_eaten_on, v_today);
  -- Sunday of last week: weeks run Sunday to Saturday, like Nutrislice's.
  v_first_day date := v_today - extract(dow from v_today)::int - 7;
begin
  if coalesce(cardinality(p_dish_ids), 0) = 0 then
    raise exception 'A meal needs at least one dish';
  end if;

  if v_eaten_on > v_today or v_eaten_on < v_first_day then
    raise exception 'Meals can be logged for last week and this week, up to today';
  end if;

  -- Only a photo in your own folder can go on your meal.
  if p_photo_path is not null
    and split_part(p_photo_path, '/', 1) <> (select auth.uid())::text then
    raise exception 'That photo belongs to someone else';
  end if;

  insert into public.meals (user_id, dining_hall_id, meal, photo_path, caption, eaten_on)
  values (
    (select auth.uid()), p_dining_hall_id, p_meal, p_photo_path,
    nullif(btrim(p_caption), ''), v_eaten_on
  )
  returning id into v_meal_id;

  insert into public.meal_dishes (meal_id, dish_id, rank_status)
  select
    v_meal_id,
    d.id,
    case when p_rank then 'pending'::public.rank_status else 'skipped'::public.rank_status end
  from public.dishes d
  where d.id = any (p_dish_ids);

  -- Friends you ate with: real accounts, not yourself, the first 10 picked.
  insert into public.meal_tags (meal_id, user_id)
  select v_meal_id, p.id
  from public.profiles p
  where p.id = any (coalesce(p_tagged, '{}')) and p.id <> (select auth.uid())
  order by array_position(p_tagged, p.id)
  limit 10;

  return v_meal_id;
end;
$$;

revoke execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[])
from public, anon;

grant execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[])
to authenticated;

-- ============================================================
-- set_meal_tags: replace who's tagged on one of your posts
-- ============================================================

create function public.set_meal_tags(p_meal_id bigint, p_user_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.meals m
    where m.id = p_meal_id and m.user_id = (select auth.uid()) and m.deleted_at is null
  ) then
    raise exception 'Post not found';
  end if;
  if coalesce(cardinality(p_user_ids), 0) > 10 then
    raise exception 'You can tag up to 10 people';
  end if;

  delete from public.meal_tags t
  where t.meal_id = p_meal_id and not (t.user_id = any (coalesce(p_user_ids, '{}')));

  -- Already tagged keep their row (and time), so they aren't notified twice.
  insert into public.meal_tags (meal_id, user_id)
  select p_meal_id, p.id
  from public.profiles p
  where p.id = any (coalesce(p_user_ids, '{}')) and p.id <> (select auth.uid())
  on conflict do nothing;
end;
$$;

revoke all on function public.set_meal_tags(bigint, uuid[]) from public, anon;
grant execute on function public.set_meal_tags(bigint, uuid[]) to authenticated;

-- ============================================================
-- posts_page: same as 20261204230100_posts_eaten_on.sql, plus 'tagged'
-- ============================================================

create or replace function list_reads.posts_page(
  p_profile uuid, p_feed boolean, p_before_at timestamptz, p_before_id bigint, p_single bigint default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  authors as (
    select following.followee_id as id
    from public.follows following, me where p_feed and following.follower_id = me.id
    union
    select case when p_feed then me.id when p_single is null then p_profile
      else (select m.user_id from public.meals m where m.id = p_single) end from me
  ),
  membership as (
    select md5(coalesce(string_agg(id::text, ',' order by id), '')) as fingerprint from authors
  ),
  candidates as materialized (
    select m.id, m.user_id, m.dining_hall_id, m.meal, m.photo_path, m.photo_deleted_at,
           m.caption, m.created_at, m.eaten_on, m.plate_title_sources
    from public.meals m
    join authors a on a.id = m.user_id
    join public.profiles author on author.id = m.user_id
    where m.deleted_at is null and (p_single is null or m.id = p_single)
      and ((p_before_at is null and p_before_id is null)
        or (m.created_at, m.id) < (p_before_at, p_before_id))
    order by m.created_at desc, m.id desc
    limit 16
  ),
  page as materialized (
    select * from candidates order by created_at desc, id desc limit 15
  ),
  saves as (
    select s.meal_id, s.saves from public.meal_save_counts(array(select id from page)) s
  )
  select jsonb_build_object(
    'viewer', (
      select jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
      from public.profiles p, me where p.id = me.id
    ),
    'after', (select jsonb_build_object('at', created_at::text, 'id', id::text)
              from page order by created_at asc, id asc limit 1),
    'hasMore', (select count(*) > 15 from candidates),
    'scope', (select fingerprint from membership),
    'posts', coalesce((
      select jsonb_agg(t.post order by t.created_at desc, t.id desc)
      from (
        select pg.id, pg.created_at, jsonb_build_object(
          'id', pg.id,
          'at', pg.created_at,
          'eatenOn', pg.eaten_on,
          'person', jsonb_build_object('id', author.id, 'username', author.username, 'display_name', author.display_name, 'avatar_url', author.avatar_url),
          'hall', (select jsonb_build_object('slug', h.slug, 'name', h.name) from public.dining_halls h where h.id = pg.dining_hall_id),
          'meal', pg.meal,
          -- A removed photo stays in storage but isn't shown.
          'photoPath', case when pg.photo_deleted_at is null then pg.photo_path end,
          'caption', pg.caption,
          -- Who the poster tagged, by shown name.
          'tagged', coalesce((
            select jsonb_agg(jsonb_build_object('id', tp.id, 'username', tp.username, 'display_name', tp.display_name, 'avatar_url', tp.avatar_url)
              order by coalesce(nullif(btrim(tp.display_name), ''), tp.username))
            from public.meal_tags t join public.profiles tp on tp.id = t.user_id
            where t.meal_id = pg.id
          ), '[]'::jsonb),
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
          'thread', list_reads.comment_page(pg.id, null, null, true)
        ) as post
        from page pg
        join public.profiles author on author.id = pg.user_id
      ) t
    ), '[]'::jsonb)
  );
$$;

-- ============================================================
-- activity_events: same as 20261204214757, plus 'tag'
-- ============================================================

create or replace function list_reads.activity_events(p_as_of timestamptz)
returns table(kind text, key text, at timestamptz, actor uuid, meal bigint, body text)
language sql stable security invoker set search_path = ''
as $$
  with bounds as (
    select (select auth.uid()) as viewer, p_as_of as latest, p_as_of - interval '30 days' as earliest
    where isfinite(p_as_of) and p_as_of <= statement_timestamp()
      and p_as_of > statement_timestamp() - interval '1 hour'
  ), mine as (
    select m.id from public.meals m, bounds b where m.user_id = b.viewer and m.deleted_at is null
  ), comment_matches as (
    select c.id, 'comment' as kind, 1 as priority
      from public.meal_comments c join mine m on m.id = c.meal_id
      cross join bounds b where c.created_at between b.earliest and b.latest
    union all
    select cm.comment_id, 'mention', 2
      from public.comment_mentions cm, bounds b
      where cm.user_id = b.viewer and cm.created_at between b.earliest and b.latest
    union all
    select c.id, 'reply', 3
      from public.meal_comments parent join public.meal_comments c on c.parent_id = parent.id
      cross join bounds b where parent.user_id = b.viewer and parent.deleted_at is null
        and c.created_at between b.earliest and b.latest
  ), comment_events as (
    select distinct on (id) id, kind from comment_matches order by id, priority desc
  )
  select 'follow', f.follower_id::text, f.created_at, f.follower_id, null::bigint, null::text
    from public.follows f, bounds b
    where f.followee_id = b.viewer and f.follower_id <> b.viewer and f.created_at between b.earliest and b.latest
  union all
  select e.kind, c.id::text, c.created_at, c.user_id, c.meal_id, c.body
    from comment_events e join public.meal_comments c on c.id = e.id
    join public.meals m on m.id = c.meal_id cross join bounds b
    where c.user_id <> b.viewer and c.deleted_at is null and m.deleted_at is null
      and c.created_at between b.earliest and b.latest
  union all
  -- Posts you're tagged in, dated when you were tagged; the poster is the actor.
  select 'tag', t.meal_id::text, t.created_at, m.user_id, t.meal_id, null
    from public.meal_tags t join public.meals m on m.id = t.meal_id cross join bounds b
    where t.user_id = b.viewer and m.user_id <> b.viewer and m.deleted_at is null
      and t.created_at between b.earliest and b.latest
  union all
  select 'save', s.id::text, s.created_at, s.user_id, s.meal_id, null
    from public.saved_plates s join mine m on m.id = s.meal_id cross join bounds b
    where s.user_id <> b.viewer and s.created_at between b.earliest and b.latest
  union all
  select 'like', l.meal_id::text, l.created_at, l.user_id, l.meal_id, null
    from public.meal_likes l join mine m on m.id = l.meal_id cross join bounds b
    where l.user_id <> b.viewer and l.created_at between b.earliest and b.latest
$$;
