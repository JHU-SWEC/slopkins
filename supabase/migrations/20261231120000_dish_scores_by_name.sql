-- Menu scores counted only the plates under a dish's current Nutrislice food
-- id, but Nutrislice gives one dish new ids and spellings over time: "Char
-- Grilled Chicken Thighs" was three rows in dishes (two spellings, 13 + 1 + 4
-- ranked plates), and the menu said "9.0 from 4 plates" for it.
--
-- dish_name_key groups a dish's rows by name. It mirrors dishNameKey in
-- packages/core/src/dining/dish-names.ts: change both together.
-- dish_scores_by_name is dish_scores for a menu's food ids, counting every
-- plate any same-named row was on, each plate once.

create function public.dish_name_key(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(p_name), '[^a-z0-9]+', ' ', 'g'))
$$;

create index dishes_name_key_idx on public.dishes (public.dish_name_key(name));

-- Runs as the caller (like the dish_scores view), so deleted, reported and
-- blocked plates drop out through meals and plate_rankings RLS.
create function public.dish_scores_by_name(p_food_ids bigint[])
returns table (nutrislice_food_id bigint, avg_score numeric, num_rankings integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with wanted as (
    select d.nutrislice_food_id, public.dish_name_key(d.name) as key
    from public.dishes d
    where d.nutrislice_food_id = any (p_food_ids[1:2000])
  ),
  plates as (
    -- distinct: a plate with two rows of the same dish counts once.
    select distinct w.nutrislice_food_id, pr.meal_id, pr.score
    from wanted w
    join public.dishes same on public.dish_name_key(same.name) = w.key
    join public.meal_dishes md on md.dish_id = same.id
    join public.plate_rankings pr on pr.meal_id = md.meal_id
    join public.meals m on m.id = pr.meal_id
  )
  select p.nutrislice_food_id, avg(p.score), count(*)::integer
  from plates p
  group by p.nutrislice_food_id
$$;

revoke all on function public.dish_scores_by_name(bigint[]) from public;
grant execute on function public.dish_scores_by_name(bigint[]) to anon, authenticated;
