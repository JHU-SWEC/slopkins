-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.my_advisory_locks() returns int language sql as $$
  select count(*)::int from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted;
$$;

-- 21 of b's posts for a to report.
create temp table posts (n int, id bigint);
grant all on posts to authenticated;
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
insert into posts select g, public.create_text_post('post ' || g) from generate_series(1, 21) g;
reset role;

-- The lock that keeps many calls at once from all passing the daily cap: held
-- until the transaction ends, so the next call waits and counts this report.
create temp table locks_before as select pg_temp.my_advisory_locks() as n;
grant select on locks_before to authenticated;
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select ok(
  (select is_new from public.report_content('spam', p_meal_id => (select id from posts where n = 1))),
  'a report is saved');
select ok(pg_temp.my_advisory_locks() > (select n from locks_before), 'and holds a per-person lock');

select public.report_content('spam', p_meal_id => id) from posts where n between 2 and 20;
select throws_ok($$select public.report_content('spam', p_meal_id => (select id from posts where n = 21))$$,
  '54000', null, 'the 21st report of the day is refused');
-- Past the cap, nothing says whether an id exists.
select throws_ok($$select public.report_content('spam', p_meal_id => 999999999)$$,
  '54000', null, 'past the cap, a missing post gets the same answer');

select * from finish();
rollback;
