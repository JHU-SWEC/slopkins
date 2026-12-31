-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$insert into public.plate_presets (name, items) values ('Usual lunch', '[{"food_id": 1, "name": "Rice"}]')$$,
  'you can save a preset');
select throws_ok(
  $$insert into public.plate_presets (user_id, name, items) values ('b0000000-0000-0000-0000-00000000000b', 'Theirs', '[{"food_id": 1, "name": "Rice"}]')$$,
  '42501', null, 'not as someone else');
select throws_ok($$insert into public.plate_presets (name, items) values (' padded ', '[{"food_id": 1, "name": "Rice"}]')$$,
  '23514', null, 'names are trimmed');
select throws_ok($$insert into public.plate_presets (name, items) values ('Empty', '[]')$$,
  '23514', null, 'a preset has at least one dish');

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.plate_presets), 0, 'someone else''s presets are private');
update public.plate_presets set name = 'Mine now';
reset role;
select is((select name from public.plate_presets where user_id = 'a0000000-0000-0000-0000-00000000000a'), 'Usual lunch', 'and can''t be changed by others');

-- Up to 50 each.
insert into public.plate_presets (user_id, name, items)
  select 'a0000000-0000-0000-0000-00000000000a', 'Preset ' || n, '[{"food_id": 1, "name": "Rice"}]'
  from generate_series(2, 50) n;
select throws_ok(
  $$insert into public.plate_presets (user_id, name, items) values ('a0000000-0000-0000-0000-00000000000a', 'One too many', '[{"food_id": 1, "name": "Rice"}]')$$,
  '54000', null, 'not a 51st');

select * from finish();
rollback;
