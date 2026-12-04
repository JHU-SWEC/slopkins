create or replace function public.get_follow_page(
  p_profile uuid, p_following boolean, p_before_at timestamptz default null, p_before_id uuid default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with edges as (
    select f.followee_id as person_id, f.created_at from public.follows f
    where p_following and f.follower_id = p_profile
    union all
    select f.follower_id, f.created_at from public.follows f
    where not p_following and f.followee_id = p_profile
  ), candidates as materialized (
    select e.person_id, e.created_at, p.username, p.display_name, p.avatar_url, p.is_developer
    from edges e join public.profiles p on p.id = e.person_id
    where (p_before_at is null and p_before_id is null) or
          (e.created_at, e.person_id) < (p_before_at, p_before_id)
    order by e.created_at desc, e.person_id desc limit 26
  ), page as (
    select * from candidates order by created_at desc, person_id desc limit 25
  )
  select jsonb_build_object(
    'hasMore', (select count(*) > 25 from candidates),
    'after', (select jsonb_build_object('at', created_at::text, 'id', person_id)
              from page order by created_at asc, person_id asc limit 1),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', person_id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url, 'is_developer', is_developer
    ) order by created_at desc, person_id desc) from page), '[]'::jsonb)
  )
$$;
