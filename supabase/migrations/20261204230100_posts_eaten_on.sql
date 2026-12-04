-- Posts carry the day the meal was eaten (eatenOn, YYYY-MM-DD), so a meal
-- logged for an earlier day (log_past_meals) can say so on the feed:
-- "Nolan's · Tuesday dinner · 2m ago". Same functions as before otherwise;
-- create or replace keeps their grants.

create or replace function public.get_posts(p_author_ids uuid[], p_limit int default 30, p_meal_ids bigint[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  page as (
    select m.id, m.user_id, m.dining_hall_id, m.meal, m.photo_path, m.photo_deleted_at, m.caption, m.created_at, m.eaten_on, m.plate_title_sources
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
          'eatenOn', pg.eaten_on,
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
