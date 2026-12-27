-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.dishes (nutrislice_food_id, name) values (999000001, 'Test rice');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create temp table t (words bigint, photo bigint, both_ bigint);
grant all on t to authenticated;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
insert into t select
  public.create_text_post('  hello  '),
  public.create_text_post(null, 'a0000000-0000-0000-0000-00000000000a/1.jpg'),
  public.create_text_post('look', 'a0000000-0000-0000-0000-00000000000a/2.jpg');

select results_eq(
  $$select post ->> 'kind', post ->> 'caption', post -> 'hall' from jsonb_array_elements(public.get_feed_page() -> 'posts') post
    where (post ->> 'id')::bigint = (select words from t)$$,
  $$values ('note', 'hello', 'null'::jsonb)$$, 'on the feed, trimmed, with no hall');

select throws_ok($$select public.create_text_post('   ')$$, 'P0001', null, 'not blank');
select throws_ok($$select public.create_text_post(repeat('x', 501))$$, 'P0001', null, 'not too long');
select throws_ok($$select public.create_text_post('hi', 'b0000000-0000-0000-0000-00000000000b/1.jpg')$$, 'P0001', null, 'not someone else''s photo');
select throws_ok($$insert into public.meals (user_id, kind) values (auth.uid(), 'note')$$, '23514', null, 'not empty through a direct insert');
select throws_ok($$insert into public.meals (user_id) values (auth.uid())$$, '23514', null, 'a plate still needs its hall');

-- It can't be edited down to nothing.
select throws_ok($$select public.set_meal_caption((select words from t), ' ')$$, '23514', null, 'the only text stays');
select throws_ok($$select public.remove_meal_photo((select photo from t))$$, '23514', null, 'the only photo stays');
select lives_ok($$select public.remove_meal_photo((select both_ from t))$$, 'a photo beside text can go');
select throws_ok($$select public.set_meal_caption((select both_ from t), null)$$, '23514', null, 'and then the text stays');

-- It isn't a plate.
select throws_ok($$select public.rank_plate((select words from t), 'liked', 0)$$, 'P0001', null, 'not ranked');
select throws_ok($$insert into public.meal_dishes (meal_id, dish_id) select words, (select id from public.dishes where nutrislice_food_id = 999000001) from t$$,
  'P0001', null, 'no dishes');

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select throws_ok($$insert into public.saved_plates (meal_id, user_id) select words, auth.uid() from t$$, 'P0001', null, 'not saved');
select lives_ok($$select public.add_comment((select words from t), 'hi')$$, 'commented on');
select lives_ok($$insert into public.meal_likes (meal_id, user_id) select words, auth.uid() from t$$, 'liked');

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select lives_ok($$select public.soft_delete_meal((select photo from t))$$, 'deleted');
reset role;
set local role anon;
select throws_ok($$select public.create_text_post('hi')$$, '42501', null, 'not for visitors');
reset role;
select * from finish();
rollback;
