-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('c0000000-0000-0000-0000-00000000000c', 'c@example.com');
insert into public.dishes (nutrislice_food_id, name) values (999000012, 'Test rice');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.save(p_meal bigint) returns void language sql as $$
  insert into public.saved_plates (user_id, meal_id, dining_hall_id, meal, dish_ids)
  values (auth.uid(), p_meal, (select id from public.dining_halls limit 1), 'lunch',
    array(select id from public.dishes where nutrislice_food_id = 999000012));
$$;
-- Bob's two posts, and Alice's.
create temp table t (bobs bigint, bobs_deleted bigint, alices bigint);
grant all on t to authenticated;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
insert into t (bobs, bobs_deleted) select
  public.log_meal((select id from public.dining_halls limit 1), 'lunch', array(select id from public.dishes where nutrislice_food_id = 999000012)),
  public.log_meal((select id from public.dining_halls limit 1), 'lunch', array(select id from public.dishes where nutrislice_food_id = 999000012));
select public.soft_delete_meal(bobs_deleted) from t;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
update t set alices = public.log_meal((select id from public.dining_halls limit 1), 'lunch', array(select id from public.dishes where nutrislice_food_id = 999000012));

-- Carol
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c');
select public.complete_profile_onboarding('carol_t', 'Carol');
select lives_ok($$select pg_temp.save(bobs) from t$$, 'a post you can see can be saved');
select throws_ok($$select pg_temp.save(bobs_deleted) from t$$, '42501', null, 'a deleted post can''t');

-- Bob blocks Alice
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.block_user('a0000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select throws_ok($$select pg_temp.save(bobs) from t$$, '42501', null, 'nor can a post by someone who blocked you');
select lives_ok($$select pg_temp.save(alices) from t$$, 'your own post is fine');
reset role;
select is((select count(*)::int from public.saved_plates where meal_id = (select bobs from t)), 1, 'only Carol''s save counted');

select * from finish();
rollback;
