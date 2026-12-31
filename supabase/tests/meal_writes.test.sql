-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.dishes (nutrislice_food_id, name) values (999000001, 'Test rice');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.my_advisory_locks() returns int language sql as $$
  select count(*)::int from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted;
$$;
-- Logs and ranks a lunch with this client id, first in its group.
create function pg_temp.save(p_client uuid) returns bigint language sql as $$
  select public.log_and_rank_meal((select min(id) from public.dining_halls), 'lunch',
    array(select id from public.dishes where nutrislice_food_id = 999000001), 'liked', p_client_id => p_client);
$$;
-- Fills someone's day up to the limit of 30, as the secret key would.
create function pg_temp.fill_day(p_user uuid) returns void language sql as $$
  insert into public.meals (user_id, kind, caption)
  select p_user, 'note', 'filler ' || g
  from generate_series(1, 30 - (select count(*)::int from public.meals where user_id = p_user and created_at > now() - interval '24 hours')) g;
$$;
create temp table t (first bigint, again bigint, locks int);
grant all on t to authenticated;
insert into t default values;

-- Posts are soft-deleted under the same lock as saving, since a delete moves
-- the plates after it up one. (b holds no lock yet in this transaction.)
insert into public.meals (user_id, kind, caption) values ('b0000000-0000-0000-0000-00000000000b', 'note', 'old post');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
update t set locks = pg_temp.my_advisory_locks();
select public.soft_delete_meal((select max(id) from public.meals where user_id = auth.uid()));
select ok(pg_temp.my_advisory_locks() > (select locks from t), 'deleting a post takes the plate-list lock');

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
update t set first = pg_temp.save('11111111-1111-4111-8111-111111111111');
update t set again = pg_temp.save('11111111-1111-4111-8111-111111111111');
select is((select again from t), (select first from t), 'a retry returns the first meal');
select is((select array_agg(row(meal_id, deleted)::text) from public.my_meal_by_client_id('11111111-1111-4111-8111-111111111111')),
  (select array[row(first, false)::text] from t), 'which my_meal_by_client_id finds');

select public.soft_delete_meal(first) from t;
select throws_ok($$delete from public.meals where user_id = auth.uid()$$, '42501', null,
  'nobody hard-deletes their meals, which would make room under the daily limit');

-- Sent again after the post was deleted, on a full day: "already saved",
-- not the daily limit.
reset role;
select pg_temp.fill_day('a0000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select throws_ok($$select pg_temp.save('11111111-1111-4111-8111-111111111111')$$, '23505', null,
  'a deleted post sent again is already saved');
select is((select array_agg(deleted) from public.my_meal_by_client_id('11111111-1111-4111-8111-111111111111')),
  array[true], 'and my_meal_by_client_id says it was deleted');
select throws_ok($$select pg_temp.save('22222222-2222-4222-8222-222222222222')$$, 'SK003', null,
  'a new meal on a full day is over the limit');

-- Someone else's day stays theirs.
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.my_meal_by_client_id('11111111-1111-4111-8111-111111111111')), 0,
  'another person''s client id finds nothing');
reset role;
select pg_temp.fill_day('b0000000-0000-0000-0000-00000000000b');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select throws_ok($$insert into public.meals (user_id, kind, caption) values ('b0000000-0000-0000-0000-00000000000b', 'note', 'hi')$$,
  '42501', null, 'a meal for someone else is refused by RLS, without saying whether their day is full');
reset role;

select * from finish();
rollback;
