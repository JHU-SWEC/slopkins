-- Cursor pagination for chronological post lists. Keep the legacy post RPCs
-- and their full response shapes through the rollout and rollback window.
create schema if not exists list_reads;
grant usage on schema list_reads to anon, authenticated;

create function list_reads.comment_page(
  p_meal bigint, p_before_at timestamptz, p_before_id bigint, p_preview boolean
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with viewer as (select (select auth.uid()) as id),
  eligible as not materialized (
    select c.id, c.created_at, c.body, c.user_id, p.username, p.display_name, p.avatar_url
    from public.meal_comments c join public.profiles p on p.id = c.user_id, viewer
    where viewer.id is not null and c.meal_id = p_meal and c.deleted_at is null
  ),
  candidates as materialized (
    select * from eligible
    where (p_before_at is null and p_before_id is null) or
      (created_at, id) < (p_before_at, p_before_id)
    order by created_at desc, id desc limit case when p_preview then 3 else 21 end
  ),
  page as (
    select * from candidates order by created_at desc, id desc limit case when p_preview then 2 else 20 end
  )
  select jsonb_build_object(
    'total', (select count(*) from eligible),
    'hasMore', (select count(*) > case when p_preview then 2 else 20 end from candidates),
    'after', (select jsonb_build_object('id', id::text, 'at', created_at::text)
              from page order by created_at asc, id asc limit 1),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'at', c.created_at, 'body', c.body,
      'person', jsonb_build_object('id', c.user_id, 'username', c.username,
        'display_name', c.display_name, 'avatar_url', c.avatar_url),
      'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
      'likedByMe', exists (select 1 from public.comment_likes l, viewer v
                           where l.comment_id = c.id and l.user_id = v.id)
    ) order by c.created_at asc, c.id asc) from page c), '[]'::jsonb)
  )
$$;

revoke all on function list_reads.comment_page(bigint, timestamptz, bigint, boolean) from public;
grant execute on function list_reads.comment_page(bigint, timestamptz, bigint, boolean) to anon, authenticated;

create function public.get_comments_page(
  p_meal bigint, p_before_at timestamptz default null, p_before_id bigint default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select list_reads.comment_page(p_meal, p_before_at, p_before_id, false) $$;

revoke all on function public.get_comments_page(bigint, timestamptz, bigint) from public;
grant execute on function public.get_comments_page(bigint, timestamptz, bigint) to authenticated;

create function list_reads.posts_page(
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
           m.caption, m.created_at, m.plate_title_sources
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

revoke all on function list_reads.posts_page(uuid, boolean, timestamptz, bigint, bigint) from public;
grant execute on function list_reads.posts_page(uuid, boolean, timestamptz, bigint, bigint) to anon, authenticated;

create function public.get_feed_page(p_before_at timestamptz default null, p_before_id bigint default null)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select list_reads.posts_page(null, true, p_before_at, p_before_id) $$;

create function public.get_profile_posts_page(
  p_profile uuid, p_before_at timestamptz default null, p_before_id bigint default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select list_reads.posts_page(p_profile, false, p_before_at, p_before_id) $$;

revoke all on function public.get_feed_page(timestamptz, bigint) from public;
revoke all on function public.get_profile_posts_page(uuid, timestamptz, bigint) from public;
grant execute on function public.get_feed_page(timestamptz, bigint) to authenticated;
grant execute on function public.get_profile_posts_page(uuid, timestamptz, bigint) to anon, authenticated;


create function public.get_post_detail_v2(p_meal bigint)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select list_reads.posts_page(null, false, null, null, p_meal) $$;

revoke all on function public.get_post_detail_v2(bigint) from public;
grant execute on function public.get_post_detail_v2(bigint) to anon, authenticated;
