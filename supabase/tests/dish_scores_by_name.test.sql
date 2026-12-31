-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select is(public.dish_name_key('  Char-Grilled  Chicken Thighs '), 'char grilled chicken thighs', 'name key: lowercase, punctuation and spacing folded');
select is(public.dish_name_key('Mac & Cheese'), 'mac cheese', 'name key: symbols become one space');

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
-- One dish under three Nutrislice ids and two spellings, plus a different dish.
insert into public.dishes (nutrislice_food_id, name) values
  (999000101, 'Char Grilled Chicken Thighs'),
  (999000102, 'Char-Grilled Chicken Thighs'),
  (999000103, 'char grilled chicken thighs'),
  (999000104, 'Grilled Chicken');
create function pg_temp.dish(p_food bigint) returns bigint language sql as $$
  select id from public.dishes where nutrislice_food_id = p_food
$$;
create function pg_temp.plate(p_user uuid, p_foods bigint[], p_sentiment public.sentiment, p_score numeric) returns bigint
language plpgsql as $$
declare v_meal bigint;
begin
  insert into public.meals (user_id, dining_hall_id, meal)
  values (p_user, (select id from public.dining_halls limit 1), 'lunch')
  returning id into v_meal;
  insert into public.meal_dishes (meal_id, dish_id) select v_meal, pg_temp.dish(f) from unnest(p_foods) f;
  insert into public.plate_rankings (meal_id, user_id, sentiment, score) values (v_meal, p_user, p_sentiment, p_score);
  return v_meal;
end;
$$;
create temp table t (first bigint);
insert into t select pg_temp.plate('a0000000-0000-0000-0000-00000000000a', array[999000101]::bigint[], 'liked', 10);
-- Two rows of the same dish on one plate.
select pg_temp.plate('a0000000-0000-0000-0000-00000000000a', array[999000102, 999000103]::bigint[], 'liked', 8);
select pg_temp.plate('b0000000-0000-0000-0000-00000000000b', array[999000104]::bigint[], 'fine', 5);

select results_eq(
  $$select nutrislice_food_id, avg_score, num_rankings from public.dish_scores_by_name(array[999000102, 999000104]::bigint[]) order by 1$$,
  $$values (999000102::bigint, 9::numeric, 2), (999000104::bigint, 5::numeric, 1)$$,
  'every spelling and id counts, each plate once');

update public.meals set deleted_at = now() where id = (select first from t);
select set_config('role', 'authenticated', true),
       set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select results_eq(
  $$select avg_score, num_rankings from public.dish_scores_by_name(array[999000101]::bigint[])$$,
  $$values (8::numeric, 1)$$,
  'a deleted plate drops out (RLS, as the caller)');
reset role;

select is((select count(*)::int from public.dish_scores_by_name(array[-1]::bigint[])), 0, 'an unknown id has no score');

select * from finish();
rollback;
