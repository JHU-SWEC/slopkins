-- Preserve reply and mention notification priority within one cursor timeline.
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
  select 'save', s.id::text, s.created_at, s.user_id, s.meal_id, null
    from public.saved_plates s join mine m on m.id = s.meal_id cross join bounds b
    where s.user_id <> b.viewer and s.created_at between b.earliest and b.latest
  union all
  select 'like', l.meal_id::text, l.created_at, l.user_id, l.meal_id, null
    from public.meal_likes l join mine m on m.id = l.meal_id cross join bounds b
    where l.user_id <> b.viewer and l.created_at between b.earliest and b.latest
$$;

create or replace function public.count_activity_events(p_as_of timestamptz, p_seen timestamptz default null)
returns bigint language sql stable security invoker set search_path = ''
as $$ select count(*) from list_reads.activity_events(p_as_of) where p_seen is null or at > p_seen $$;

create or replace function public.get_activity_page(
  p_as_of timestamptz, p_before_at timestamptz default null, p_before_kind text default null,
  p_before_key text default null, p_legacy boolean default false
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with raw as materialized (
    select e.* from list_reads.activity_events(p_as_of) e join public.profiles p on p.id = e.actor
  ), likes as materialized (
    select * from raw where kind = 'like' order by at desc, actor desc, meal desc
    limit case when p_legacy then 300 else null end
  ), groups as (
    select distinct on (meal) kind, key, at, actor, meal, body
    from likes order by meal, at desc, actor desc
  ), timeline as (
    select * from raw where kind <> 'like' union all select * from groups
  ), candidates as materialized (
    select * from timeline
    where (p_before_at is null and p_before_kind is null and p_before_key is null) or
      (at, kind collate "C", key collate "C") < (p_before_at, p_before_kind collate "C", p_before_key collate "C")
    order by at desc, kind collate "C" desc, key collate "C" desc
    limit case when p_legacy then 61 else 26 end
  ), page as (
    select * from candidates order by at desc, kind collate "C" desc, key collate "C" desc
    limit case when p_legacy then 60 else 25 end
  )
  select jsonb_build_object(
    'valid', isfinite(p_as_of) and p_as_of <= statement_timestamp()
      and p_as_of > statement_timestamp() - interval '1 hour',
    'hasMore', (select count(*) > case when p_legacy then 60 else 25 end from candidates),
    'after', (select jsonb_build_object('at', list_reads.activity_timestamp(at), 'kind', kind, 'key', key)
              from page order by at asc, kind collate "C" asc, key collate "C" asc limit 1),
    'items', coalesce((select jsonb_agg(
      jsonb_build_object(
        'kind', e.kind, 'key', e.kind || '-' || e.key, 'at', list_reads.activity_timestamp(e.at),
        'person', jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
      ) || case when e.kind = 'follow' then jsonb_build_object('iFollow', exists (
        select 1 from public.follows f where f.follower_id = (select auth.uid()) and f.followee_id = e.actor
      )) else jsonb_build_object('post', jsonb_build_object(
        'id', m.id, 'meal', m.meal, 'photoPath', case when m.photo_deleted_at is null then m.photo_path end,
        'hall', case when h.id is not null then jsonb_build_object('slug', h.slug, 'name', h.name) end
      )) end
      || case when e.kind in ('comment', 'reply', 'mention') then jsonb_build_object('body', e.body, 'commentId', e.key::bigint) else '{}'::jsonb end
      || case when e.kind = 'like' then jsonb_build_object(
        'others', coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'username', a.username,
                 'display_name', a.display_name, 'avatar_url', a.avatar_url) order by x.at desc, x.actor desc)
          from (select l.at, l.actor from likes l where l.meal = e.meal and l.actor <> e.actor
                order by l.at desc, l.actor desc limit case when p_legacy then 299 else 1 end) x
          join public.profiles a on a.id = x.actor
        ), '[]'::jsonb)
      ) || case when p_legacy then '{}'::jsonb else jsonb_build_object('remaining',
        greatest((select count(*) - 2 from likes l where l.meal = e.meal), 0)
      ) end else '{}'::jsonb end
      order by e.at desc, e.kind collate "C" desc, e.key collate "C" desc
    ) from page e join public.profiles p on p.id = e.actor
      left join public.meals m on m.id = e.meal
      left join public.dining_halls h on h.id = m.dining_hall_id), '[]'::jsonb)
  )
$$;

-- Project each comment with its reply metadata and resolved mentions.
create function list_reads.comment_item(c public.meal_comments)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', (c).id, 'at', (c).created_at, 'body', (c).body, 'parentId', (
      select root.id from public.meal_comments root where root.id = (c).parent_id
        and root.meal_id = (c).meal_id and root.deleted_at is null
    ),
    'person', jsonb_build_object('id', p.id, 'username', p.username,
      'display_name', p.display_name, 'avatar_url', p.avatar_url),
    'mentions', coalesce((select jsonb_agg(mp.username order by mp.username)
      from public.comment_mentions cm join public.profiles mp on mp.id = cm.user_id
      where cm.comment_id = (c).id), '[]'::jsonb),
    'likes', (select count(*) from public.comment_likes l where l.comment_id = (c).id),
    'likedByMe', exists (select 1 from public.comment_likes l
      where l.comment_id = (c).id and l.user_id = (select auth.uid())),
    'replyCount', case when (c).parent_id is null then (
      select count(*) from public.meal_comments r
      where r.meal_id = (c).meal_id and r.parent_id = (c).id and r.deleted_at is null
    ) else 0 end
  )
  from public.profiles p where p.id = (c).user_id and (select auth.uid()) is not null
$$;

-- Root threads and replies have separate bounded traversals. Notify links can
-- hydrate a single target with its root separately from those traversals.
create function list_reads.thread_page(
  p_meal bigint, p_parent bigint, p_before_at timestamptz, p_before_id bigint, p_preview boolean
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with eligible as not materialized (
    select c.* from public.meal_comments c
    join public.meals m on m.id = c.meal_id
    where c.meal_id = p_meal and c.deleted_at is null and m.deleted_at is null
      and (select auth.uid()) is not null
      and ((p_parent is null and not exists (
        select 1 from public.meal_comments root where root.id = c.parent_id
          and root.meal_id = p_meal and root.deleted_at is null
      )) or (
        c.parent_id = p_parent and exists (
          select 1 from public.meal_comments root where root.id = p_parent
            and root.meal_id = p_meal and root.deleted_at is null
        )
      ))
  ), candidates as materialized (
    select * from eligible
    where (p_before_at is null and p_before_id is null)
      or (created_at, id) < (p_before_at, p_before_id)
    order by created_at desc, id desc limit case when p_preview then 3 else 21 end
  ), page as (
    select * from candidates order by created_at desc, id desc limit case when p_preview then 2 else 20 end
  )
  select jsonb_build_object(
    'total', (select count(*) from eligible),
    'commentTotal', case when p_parent is null then (
      select count(*) from public.meal_comments c join public.meals m on m.id = c.meal_id
      where c.meal_id = p_meal and c.deleted_at is null and m.deleted_at is null
        and (select auth.uid()) is not null
    ) end,
    'hasMore', (select count(*) > case when p_preview then 2 else 20 end from candidates),
    'after', (select jsonb_build_object('id', id::text, 'at', created_at::text)
      from page order by created_at asc, id asc limit 1),
    'items', coalesce((select jsonb_agg(list_reads.comment_item(c) order by p.created_at, p.id)
      from page p join public.meal_comments c on c.id = p.id), '[]'::jsonb)
  )
$$;

create or replace function list_reads.comment_page(
  p_meal bigint, p_before_at timestamptz, p_before_id bigint, p_preview boolean
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select list_reads.thread_page(p_meal, null, p_before_at, p_before_id, p_preview) $$;

create function public.get_comment_replies(
  p_meal bigint, p_parent bigint, p_before_at timestamptz default null, p_before_id bigint default null
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select list_reads.thread_page(p_meal, p_parent, p_before_at, p_before_id, false) $$;

create function public.get_comment_focus(p_meal bigint, p_comment bigint)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('root', case when parent.id is null then list_reads.comment_item(target) else list_reads.comment_item(parent) end,
    'reply', case when parent.id is not null then list_reads.comment_item(target) end)
  from public.meal_comments target join public.meals m on m.id = target.meal_id
  left join public.meal_comments parent on parent.id = target.parent_id
    and parent.meal_id = target.meal_id and parent.deleted_at is null
  where target.id = p_comment and m.id = p_meal
    and target.deleted_at is null and m.deleted_at is null
    and (select auth.uid()) is not null
$$;

revoke all on function list_reads.comment_item(public.meal_comments) from public;
revoke all on function list_reads.thread_page(bigint, bigint, timestamptz, bigint, boolean) from public;
revoke all on function public.get_comment_replies(bigint, bigint, timestamptz, bigint) from public;
revoke all on function public.get_comment_focus(bigint, bigint) from public;
grant execute on function list_reads.comment_item(public.meal_comments) to anon, authenticated;
grant execute on function list_reads.thread_page(bigint, bigint, timestamptz, bigint, boolean) to anon, authenticated;
grant execute on function public.get_comment_replies(bigint, bigint, timestamptz, bigint) to authenticated;
grant execute on function public.get_comment_focus(bigint, bigint) to authenticated;
