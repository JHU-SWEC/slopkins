-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('c0000000-0000-0000-0000-00000000000c', 'c@example.com');
-- The number goes first: a new account's placeholder username is "user_" and
-- the first 12 hex digits of its id, so ids differing only at the end collide.
insert into auth.users (id, email)
  select ('dd' || lpad(n::text, 2, '0') || '0000-0000-0000-0000-000000000000')::uuid, 'd' || n || '@example.com'
  from generate_series(1, 10) n;
-- Accounts still on that placeholder are hidden from everyone else, so give
-- them names, as real people tagged would have.
update public.profiles set username = 'tagged_' || substr(id::text, 3, 2) where id::text like 'dd%';
insert into public.dishes (nutrislice_food_id, name) values (999000011, 'Test rice');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create temp table t (meal bigint);
grant all on t to authenticated;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
insert into t (meal) select public.log_meal((select id from public.dining_halls limit 1), 'lunch', array(select id from public.dishes where nutrislice_food_id = 999000011));

-- Bob blocks Alice, so Alice can't tag him.
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
select public.block_user('a0000000-0000-0000-0000-00000000000a');

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
insert into public.meal_tags (meal_id, user_id) select meal, 'b0000000-0000-0000-0000-00000000000b' from t;
insert into public.meal_tags (meal_id, user_id) select meal, 'c0000000-0000-0000-0000-00000000000c' from t;
reset role;
select is((select count(*)::int from public.meal_tags where user_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'someone in a block with the poster isn''t tagged');
select is((select count(*)::int from public.meal_tags where user_id = 'c0000000-0000-0000-0000-00000000000c'), 1, 'anyone else is');

-- Up to ten.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select lives_ok($$insert into public.meal_tags (meal_id, user_id) select t.meal, p.id from t, public.profiles p where p.id::text like 'dd%' and p.id <> 'dd100000-0000-0000-0000-000000000000'$$, 'nine more is ten');
select throws_ok($$insert into public.meal_tags (meal_id, user_id) select meal, 'dd100000-0000-0000-0000-000000000000' from t$$, '54000', null, 'not an eleventh');
select lives_ok($$insert into public.meal_tags (meal_id, user_id) select meal, 'c0000000-0000-0000-0000-00000000000c' from t on conflict do nothing$$, 'adding someone already tagged is fine at ten');
select lives_ok($$select public.set_meal_tags((select meal from t), array(select user_id from public.meal_tags where meal_id = (select meal from t)))$$, 'so is keeping all ten with set_meal_tags');
reset role;
select is((select count(*)::int from public.meal_tags where meal_id = (select meal from t)), 10, 'ten tags');

select * from finish();
rollback;
