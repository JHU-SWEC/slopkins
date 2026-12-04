-- Meals can be logged for a past day: a late dinner ranked after midnight, or
-- one you forgot. log_meal takes the day it was eaten: today or any earlier
-- day the menu can be browsed for, back to last week's Sunday (Baltimore time;
-- canLogOn in lib/dates.ts, change both together).
-- Same as the captions version otherwise.

drop function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text);

create function public.log_meal(
  p_dining_hall_id bigint,
  p_meal public.meal_type,
  p_dish_ids bigint[],
  p_rank boolean default true,
  p_photo_path text default null,
  p_caption text default null,
  p_eaten_on date default null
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

  return v_meal_id;
end;
$$;

revoke execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date)
from public, anon;

grant execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date)
to authenticated;
