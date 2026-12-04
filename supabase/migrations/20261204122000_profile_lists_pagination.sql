create function public.get_follow_page(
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
    select e.person_id, e.created_at, p.username, p.display_name, p.avatar_url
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
      'id', person_id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url
    ) order by created_at desc, person_id desc) from page), '[]'::jsonb)
  )
$$;

create function public.get_bookmark_page(
  p_profile uuid, p_plates boolean, p_before_at timestamptz default null, p_before_id bigint default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with bookmarks as not materialized (
    select a.dish_id as id, a.created_at from public.dish_alerts a
    join public.dishes d on d.id = a.dish_id
    where not p_plates and a.user_id = p_profile
    union all
    select p.id, p.created_at from public.saved_plates p where p_plates and p.user_id = p_profile
  ), candidates as materialized (
    select * from bookmarks
    where (p_before_at is null and p_before_id is null) or (created_at, id) < (p_before_at, p_before_id)
    order by created_at desc, id desc limit 21
  ), page as (
    select * from candidates order by created_at desc, id desc limit 20
  ), cards as (
    select pg.id, pg.created_at, jsonb_build_object(
      'saved_at', pg.created_at,
      'dish', jsonb_build_object(
        'id', d.id, 'name', d.name, 'calories', d.calories, 'rankable', d.rankable,
        'hall_slug', place.hall_slug, 'station', place.station
      )
    ) as card
    from page pg join public.dishes d on d.id = pg.id
    left join lateral (
      select h.slug as hall_slug, mi.station
      from public.menu_items mi join public.nutrislice_menus nm on nm.id = mi.nutrislice_menu_id
      join public.dining_halls h on h.id = nm.dining_hall_id
      where mi.dish_id = d.id order by mi.served_on desc, mi.id desc limit 1
    ) place on true
    where not p_plates
    union all
    select pg.id, pg.created_at, jsonb_build_object(
      'id', sp.id, 'meal_id', m.id, 'meal', sp.meal, 'saved_at', pg.created_at,
      'hall', case when h.id is not null then jsonb_build_object('slug', h.slug, 'name', h.name) end,
      'photo_path', case when m.photo_deleted_at is null then m.photo_path end,
      'from', case when p.id is not null then jsonb_build_object('username', p.username, 'display_name', p.display_name) end,
      'dishes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by x.ord)
        from unnest(sp.dish_ids) with ordinality as x(dish_id, ord)
        join public.dishes d on d.id = x.dish_id), '[]'::jsonb)
    )
    from page pg join public.saved_plates sp on sp.id = pg.id
    left join public.dining_halls h on h.id = sp.dining_hall_id
    left join public.meals m on m.id = sp.meal_id and m.deleted_at is null
    left join public.profiles p on p.id = m.user_id
    where p_plates
  )
  select jsonb_build_object(
    'total', (select count(*) from bookmarks),
    'hasMore', (select count(*) > 20 from candidates),
    'after', (select jsonb_build_object('at', created_at::text, 'id', id::text)
              from page order by created_at asc, id asc limit 1),
    'items', coalesce((select jsonb_agg(card order by created_at desc, id desc) from cards), '[]'::jsonb)
  )
$$;

revoke all on function public.get_follow_page(uuid, boolean, timestamptz, uuid) from public;
revoke all on function public.get_bookmark_page(uuid, boolean, timestamptz, bigint) from public;
grant execute on function public.get_follow_page(uuid, boolean, timestamptz, uuid) to anon, authenticated;
grant execute on function public.get_bookmark_page(uuid, boolean, timestamptz, bigint) to anon, authenticated;
