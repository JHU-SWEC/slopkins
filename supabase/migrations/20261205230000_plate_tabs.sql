-- Adds 'tabs' to ranked and saved plates: the menus (stalls) their dishes came
-- from, from meals.plate_title_sources, so the app can say "Mo's Place, Student Center"
-- instead of just "Student Center" (placeName in lib/halls.ts). Otherwise unchanged:
-- get_rankings_page from 20261204121000_rankings_and_eatmap_pagination.sql,
-- get_bookmark_page from 20261204122000_profile_lists_pagination.sql. Same
-- signatures, so grants carry over; jsonb results, so older readers ignore the key.

create or replace function public.get_rankings_page(
  p_profile uuid, p_worst boolean default false, p_day date default null,
  p_window_end date default null, p_score numeric default null, p_meal_id bigint default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with clock as (
    select (statement_timestamp() at time zone 'America/New_York')::date as today
  ), validity as (
    select p_day is null or coalesce(
      p_window_end = today and
      p_day between (date_trunc('month', today::timestamp) - interval '5 months')::date and today, false
    ) as ok from clock
  ), eligible as (
    select r.meal_id, r.score, r.sentiment, r.comment
    from public.plate_rankings r
    join public.meals m on m.id = r.meal_id
    where p_day is null and r.user_id = p_profile and m.user_id = p_profile and m.deleted_at is null
    union all
    -- Keep an exact date predicate even when PostgREST uses a generic plan.
    select r.meal_id, r.score, r.sentiment, r.comment
    from public.meals m
    join public.plate_rankings r on r.meal_id = m.id and r.user_id = m.user_id
    where p_day is not null and (select ok from validity)
      and m.user_id = p_profile and m.deleted_at is null and m.eaten_on = p_day
  ), visible as materialized (
    select *, row_number() over (order by score desc, meal_id asc) as rank from eligible
  ), metadata as (
    select count(*) as total, md5(coalesce(
      string_agg(meal_id::text || ':' || score::text, ',' order by rank), ''
    )) as revision from visible
  ), candidates as materialized (
    select * from visible
    where (p_score is null and p_meal_id is null) or
      case when p_worst
        then score > p_score or (score = p_score and meal_id < p_meal_id)
        else score < p_score or (score = p_score and meal_id > p_meal_id)
      end
    order by case when p_worst then -rank else rank end
    limit case when p_day is null then 26 else 11 end
  ), page as (
    select * from candidates
    order by case when p_worst then -rank else rank end
    limit case when p_day is null then 25 else 10 end
  )
  select jsonb_build_object(
    'windowValid', (select ok from validity), 'total', metadata.total, 'revision', metadata.revision,
    'hasMore', (select count(*) > case when p_day is null then 25 else 10 end from candidates),
    'after', (select jsonb_build_object('score', score::text, 'id', meal_id::text)
              from page order by case when p_worst then rank else -rank end limit 1),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'meal_id', p.meal_id, 'score', p.score, 'sentiment', p.sentiment, 'meal', m.meal,
          'hall_slug', h.slug, 'tabs', coalesce((select jsonb_agg(distinct s.value->>'tab') from jsonb_each(m.plate_title_sources) s where s.value ? 'tab'), '[]'::jsonb),
          'dish_names', coalesce((
            select jsonb_agg(d.name order by d.id) from public.meal_dishes md
            join public.dishes d on d.id = md.dish_id where md.meal_id = m.id
          ), '[]'::jsonb)
        ) || case when p_day is null then jsonb_build_object(
          'rank', p.rank, 'comment', p.comment, 'created_at', m.created_at, 'eaten_on', m.eaten_on,
          'photo_path', case when m.photo_deleted_at is null then m.photo_path end
        ) else '{}'::jsonb end
        order by case when p_worst then -p.rank else p.rank end
      )
      from page p join public.meals m on m.id = p.meal_id
      left join public.dining_halls h on h.id = m.dining_hall_id
    ), '[]'::jsonb)
  ) from metadata
$$;

create or replace function public.get_bookmark_page(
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
      'tabs', coalesce((select jsonb_agg(distinct s.value->>'tab') from jsonb_each(m.plate_title_sources) s where s.value ? 'tab'), '[]'::jsonb),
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
