create function public.get_eatmap(p_profile uuid, p_include_total boolean default false)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with clock as (select (statement_timestamp() at time zone 'America/New_York')::date as today),
  bounds as (select today, (date_trunc('month', today::timestamp) - interval '5 months')::date as first_day from clock),
  days as (
    select m.eaten_on as day, count(*) as count
    from public.meals m
    join public.plate_rankings r on r.meal_id = m.id and r.user_id = m.user_id
    cross join bounds b
    where m.user_id = p_profile and m.deleted_at is null and m.eaten_on between b.first_day and b.today
    group by m.eaten_on
  )
  select jsonb_build_object(
    'today', b.today, 'firstDay', b.first_day,
    'days', coalesce((select jsonb_object_agg(day::text, count) from days), '{}'::jsonb),
    'total', case when p_include_total then (
      select count(*) from public.plate_rankings r
      join public.meals m on m.id = r.meal_id
      where r.user_id = p_profile and m.deleted_at is null
    ) end
  ) from bounds b
$$;

create function public.get_rankings_page(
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
          'hall_slug', h.slug, 'dish_names', coalesce((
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

create function public.count_profile_plates(p_profile uuid)
returns bigint
language sql stable security invoker set search_path = ''
as $$
  select count(*) from public.plate_rankings r join public.meals m on m.id = r.meal_id
  where r.user_id = p_profile and m.deleted_at is null
$$;

revoke all on function public.get_eatmap(uuid, boolean) from public;
revoke all on function public.get_rankings_page(uuid, boolean, date, date, numeric, bigint) from public;
revoke all on function public.count_profile_plates(uuid) from public;
grant execute on function public.get_eatmap(uuid, boolean) to anon, authenticated;
grant execute on function public.get_rankings_page(uuid, boolean, date, date, numeric, bigint) to anon, authenticated;
grant execute on function public.count_profile_plates(uuid) to anon, authenticated;
-- The calendar filters on when a meal was eaten, rather than when it was logged.
create index meals_visible_user_eaten_on_idx
  on public.meals (user_id, eaten_on, id) where deleted_at is null;
