alter table public.activity_seen add column favorites_seen_at timestamptz;
update public.activity_seen set favorites_seen_at = seen_at;
alter table public.activity_seen alter column seen_at drop not null;
alter table public.activity_seen alter column seen_at drop default;

create function list_reads.activity_timestamp(value timestamptz)
returns text language sql immutable strict security invoker set search_path = ''
as $$ select to_char(value at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') $$;

create function list_reads.acknowledge_activity(p_expected uuid, p_social timestamptz, p_favorites timestamptz)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  applied public.activity_seen;
begin
  if actor is null or actor is distinct from p_expected then
    raise exception 'Activity viewer changed' using errcode = '42501';
  end if;
  if (p_social is null and p_favorites is null)
    or (p_social is not null and (not isfinite(p_social) or p_social > statement_timestamp()))
    or (p_favorites is not null and (not isfinite(p_favorites) or p_favorites > statement_timestamp())) then
    raise exception 'Invalid activity cutoff' using errcode = '22023';
  end if;
  insert into public.activity_seen as seen (user_id, seen_at, favorites_seen_at)
  values (actor, p_social, p_favorites)
  on conflict (user_id) do update set
    seen_at = greatest(seen.seen_at, excluded.seen_at),
    favorites_seen_at = greatest(seen.favorites_seen_at, excluded.favorites_seen_at)
  returning * into applied;
  return jsonb_build_object('viewer', actor,
    'social', list_reads.activity_timestamp(applied.seen_at),
    'favorites', list_reads.activity_timestamp(applied.favorites_seen_at));
end
$$;

create function public.acknowledge_activity_page(
  p_expected uuid, p_social timestamptz default null, p_favorites timestamptz default null
)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select list_reads.acknowledge_activity(p_expected, p_social, p_favorites) $$;

create or replace function public.mark_activity_seen()
returns timestamptz language plpgsql volatile security invoker set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  previous timestamptz;
begin
  if actor is null then return null; end if;
  select seen_at into previous from public.activity_seen where user_id = actor;
  perform list_reads.acknowledge_activity(actor, statement_timestamp(), statement_timestamp());
  return previous;
end
$$;

revoke insert (user_id), update (seen_at) on public.activity_seen from authenticated;

create function public.get_activity_state()
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'asOf', list_reads.activity_timestamp(statement_timestamp()),
    'social', list_reads.activity_timestamp(s.seen_at),
    'favorites', list_reads.activity_timestamp(s.favorites_seen_at)
  )
  from (select (select auth.uid()) as id) me
  left join public.activity_seen s on s.user_id = me.id
$$;

create function list_reads.activity_events(p_as_of timestamptz)
returns table(kind text, key text, at timestamptz, actor uuid, meal bigint, body text)
language sql stable security invoker set search_path = ''
as $$
  with bounds as (
    select (select auth.uid()) as viewer, p_as_of as latest, p_as_of - interval '30 days' as earliest
    where isfinite(p_as_of) and p_as_of <= statement_timestamp()
      and p_as_of > statement_timestamp() - interval '1 hour'
  ), mine as (
    select m.id from public.meals m, bounds b where m.user_id = b.viewer and m.deleted_at is null
  )
  select 'follow', f.follower_id::text, f.created_at, f.follower_id, null::bigint, null::text
    from public.follows f, bounds b
    where f.followee_id = b.viewer and f.follower_id <> b.viewer and f.created_at between b.earliest and b.latest
  union all
  select 'comment', c.id::text, c.created_at, c.user_id, c.meal_id, c.body
    from public.meal_comments c join mine m on m.id = c.meal_id cross join bounds b
    where c.user_id <> b.viewer and c.deleted_at is null and c.created_at between b.earliest and b.latest
  union all
  select 'save', s.id::text, s.created_at, s.user_id, s.meal_id, null
    from public.saved_plates s join mine m on m.id = s.meal_id cross join bounds b
    where s.user_id <> b.viewer and s.created_at between b.earliest and b.latest
  union all
  select 'like', l.meal_id::text, l.created_at, l.user_id, l.meal_id, null
    from public.meal_likes l join mine m on m.id = l.meal_id cross join bounds b
    where l.user_id <> b.viewer and l.created_at between b.earliest and b.latest
$$;

create function public.count_activity_events(p_as_of timestamptz, p_seen timestamptz default null)
returns bigint language sql stable security invoker set search_path = ''
as $$ select count(*) from list_reads.activity_events(p_as_of) where p_seen is null or at > p_seen $$;

create function public.get_activity_page(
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
      || case when e.kind = 'comment' then jsonb_build_object('body', e.body) else '{}'::jsonb end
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

revoke all on function list_reads.activity_timestamp(timestamptz) from public;
revoke all on function list_reads.acknowledge_activity(uuid, timestamptz, timestamptz) from public;
revoke all on function list_reads.activity_events(timestamptz) from public;
revoke all on function public.acknowledge_activity_page(uuid, timestamptz, timestamptz) from public;
revoke all on function public.get_activity_state() from public;
revoke all on function public.count_activity_events(timestamptz, timestamptz) from public;
revoke all on function public.get_activity_page(timestamptz, timestamptz, text, text, boolean) from public;
grant execute on function list_reads.activity_timestamp(timestamptz) to authenticated;
grant execute on function list_reads.acknowledge_activity(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function list_reads.activity_events(timestamptz) to authenticated;
grant execute on function public.acknowledge_activity_page(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.get_activity_state() to authenticated;
grant execute on function public.count_activity_events(timestamptz, timestamptz) to authenticated;
grant execute on function public.get_activity_page(timestamptz, timestamptz, text, text, boolean) to authenticated;
