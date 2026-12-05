-- A meal can have an optional user-written title. Feeds continue to generate
-- the title from the dish list when this is null.
alter table public.meals
  add column custom_title text check (
    custom_title is null or (
      char_length(custom_title) between 1 and 80
      and custom_title = btrim(custom_title)
    )
  );

-- The log RPC inserts the title in the same transaction as the meal.
grant insert (custom_title) on public.meals to authenticated;

drop function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[]);

create function public.log_meal(
  p_dining_hall_id bigint,
  p_meal public.meal_type,
  p_dish_ids bigint[],
  p_rank boolean default true,
  p_photo_path text default null,
  p_caption text default null,
  p_eaten_on date default null,
  p_tagged uuid[] default null,
  p_custom_title text default null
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
  v_custom_title text := nullif(btrim(p_custom_title), '');
  v_first_day date := v_today - extract(dow from v_today)::int - 7;
begin
  if coalesce(cardinality(p_dish_ids), 0) = 0 then
    raise exception 'A meal needs at least one dish';
  end if;
  if v_eaten_on > v_today or v_eaten_on < v_first_day then
    raise exception 'Meals can be logged for last week and this week, up to today';
  end if;
  if v_custom_title is not null and char_length(v_custom_title) > 80 then
    raise exception 'A post title can be at most 80 characters';
  end if;
  if p_photo_path is not null
    and split_part(p_photo_path, '/', 1) <> (select auth.uid())::text then
    raise exception 'That photo belongs to someone else';
  end if;

  insert into public.meals (user_id, dining_hall_id, meal, photo_path, caption, eaten_on, custom_title)
  values (
    (select auth.uid()), p_dining_hall_id, p_meal, p_photo_path,
    nullif(btrim(p_caption), ''), v_eaten_on, v_custom_title
  )
  returning id into v_meal_id;

  insert into public.meal_dishes (meal_id, dish_id, rank_status)
  select v_meal_id, d.id,
    case when p_rank then 'pending'::public.rank_status else 'skipped'::public.rank_status end
  from public.dishes d where d.id = any (p_dish_ids);

  insert into public.meal_tags (meal_id, user_id)
  select v_meal_id, p.id
  from public.profiles p
  where p.id = any (coalesce(p_tagged, '{}')) and p.id <> (select auth.uid())
  order by array_position(p_tagged, p.id)
  limit 10;

  return v_meal_id;
end;
$$;

revoke execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[], text)
  from public, anon;
grant execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[], text)
  to authenticated;

-- Add custom_title to all current feed, profile, and post-detail responses
-- without duplicating the cursor pagination query. The underlying page RPC
-- still applies RLS before the result is decorated.
create or replace function list_reads.attach_custom_titles(p_result jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(p_result, '{}'::jsonb) || jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(
        item.post || jsonb_build_object('customTitle', meal.custom_title)
        order by item.ordinality
      )
      from jsonb_array_elements(coalesce(p_result -> 'posts', '[]'::jsonb))
        with ordinality as item(post, ordinality)
      left join public.meals meal on meal.id = (item.post ->> 'id')::bigint
    ), '[]'::jsonb)
  )
$$;

revoke all on function list_reads.attach_custom_titles(jsonb) from public;
grant execute on function list_reads.attach_custom_titles(jsonb) to anon, authenticated;

create or replace function public.get_feed_page(
  p_before_at timestamptz default null,
  p_before_id bigint default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select list_reads.attach_custom_titles(
    list_reads.posts_page(null, true, p_before_at, p_before_id)
  )
$$;

create or replace function public.get_profile_posts_page(
  p_profile uuid,
  p_before_at timestamptz default null,
  p_before_id bigint default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select list_reads.attach_custom_titles(
    list_reads.posts_page(p_profile, false, p_before_at, p_before_id)
  )
$$;

create or replace function public.get_post_detail_v2(p_meal bigint)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select list_reads.attach_custom_titles(
    list_reads.posts_page(null, false, null, null, p_meal)
  )
$$;
