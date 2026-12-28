-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('c0000000-0000-0000-0000-00000000000c', 'c@example.com');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create temp table t (bobs_post bigint, carols_post bigint, carol_on_bob bigint, bob_on_carol bigint);
grant all on t to authenticated;
insert into t default values;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
update profiles set bio = 'my bio' where id = auth.uid();
update t set bobs_post = public.create_text_post('bob says hi');
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c');
select public.complete_profile_onboarding('carol_t', 'Carol');
update t set carols_post = public.create_text_post('carol says hi');
update t set carol_on_bob = public.add_comment(bobs_post, 'carol on bob');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
update t set bob_on_carol = public.add_comment(carols_post, 'bob on carol');

-- Alice reports Bob's post, profile and comment, and Carol's comment under
-- Bob's post, which goes when his post does.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
select public.report_content('spam', p_meal_id => bobs_post) from t;
select public.report_content('hate', p_profile_id => 'b0000000-0000-0000-0000-00000000000b');
select public.report_content('harassment', p_comment_id => bob_on_carol) from t;
select public.report_content('other', p_comment_id => carol_on_bob) from t;
reset role;

create temp view kept as
  select reason, reported_kind, reported_user_id, reported_username, reported_body, meal_id, comment_id, profile_id
  from public.content_reports where reporter_id = 'a0000000-0000-0000-0000-00000000000a';
select results_eq('select reason, reported_username, reported_body from kept order by reason',
  $$values ('harassment', 'bob_t', 'bob on carol'), ('hate', 'bob_t', E'Bob\nmy bio'),
           ('other', 'carol_t', 'carol on bob'), ('spam', 'bob_t', 'bob says hi')$$,
  'each report keeps a copy of what it was about');

-- Bob deletes his account.
delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from kept), 4, 'every report outlives the account it was about');
select results_eq('select reason, reported_kind, reported_user_id::text, reported_body from kept order by reason',
  $$values ('harassment', 'comment', 'b0000000-0000-0000-0000-00000000000b', 'bob on carol'),
           ('hate', 'profile', 'b0000000-0000-0000-0000-00000000000b', E'Bob\nmy bio'),
           ('other', 'comment', 'c0000000-0000-0000-0000-00000000000c', 'carol on bob'),
           ('spam', 'meal', 'b0000000-0000-0000-0000-00000000000b', 'bob says hi')$$,
  'with whose it was and the text');
select is((select count(*)::int from kept where num_nonnulls(meal_id, comment_id, profile_id) > 0), 0,
  'and no link to what is gone');

-- A report still needs a target when it's made.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select throws_ok($$select public.report_content('spam', p_meal_id => (select bobs_post from t))$$,
  '22023', null, 'a deleted post cannot be reported');
reset role;

select * from finish();
rollback;
