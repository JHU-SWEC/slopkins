-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');

create temp table files (bucket text, folder text, file text, purged boolean, why text);
insert into files values
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'live', false, 'a live post'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'old-post', true, 'post deleted 31 days ago'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'new-post', false, 'post deleted 29 days ago'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'old-photo', true, 'photo removed 31 days ago, post still up'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'both', false, 'one deleted post and one live post'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'both-gone', true, 'photo and then post deleted'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'borrowed', false, 'someone else''s deleted post points at it'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a', 'unposted', false, 'uploaded and never posted'),
  ('avatars', 'a0000000-0000-0000-0000-00000000000a', 'me', false, 'a profile photo'),
  ('avatars', 'c0000000-0000-0000-0000-00000000000c', 'gone', true, 'account deleted'),
  ('meal-photos', 'c0000000-0000-0000-0000-00000000000c', 'gone', true, 'account deleted'),
  ('avatars', 'team', 'logo', false, 'not a user''s folder'),
  ('plate-scan-models', 'c0000000-0000-0000-0000-00000000000c', 'model', false, 'another bucket');
insert into storage.objects (bucket_id, name, created_at)
  select bucket, folder || '/' || file, now() - interval '2 days' from files;
insert into storage.objects (bucket_id, name) values ('avatars', 'c0000000-0000-0000-0000-00000000000c/just-now');

create function pg_temp.post(p_user text, p_file text, p_deleted int, p_photo_deleted int) returns void language sql as $$
  insert into public.meals (user_id, dining_hall_id, photo_path, deleted_at, photo_deleted_at)
  select (p_user || '0000000-0000-0000-0000-00000000000' || p_user)::uuid, (select min(id) from public.dining_halls),
    'a0000000-0000-0000-0000-00000000000a/' || p_file, now() - make_interval(days => p_deleted), now() - make_interval(days => p_photo_deleted);
$$;
select pg_temp.post('a', 'live', null, null), pg_temp.post('a', 'old-post', 31, null), pg_temp.post('a', 'new-post', 29, null),
  pg_temp.post('a', 'old-photo', null, 31), pg_temp.post('a', 'both', 31, null), pg_temp.post('a', 'both', null, null),
  pg_temp.post('a', 'both-gone', 2, 40), pg_temp.post('b', 'borrowed', 31, null);

create temp view mine as select bucket_id, name from public.photos_to_purge(1000)
  where name ~ '^(a0000000|c0000000|team)';
select results_eq(
  'select bucket_id, name from mine order by 1, 2',
  $$select bucket, folder || '/' || file from files where purged order by 1, 2$$,
  'exactly the expired and ownerless files');
select is((select count(*)::int from public.photos_to_purge(2)), 2, 'in batches');
set local role authenticated;
select throws_ok('select * from public.photos_to_purge()', '42501', null, 'not for users');
reset role;

-- A deleted account's reports stay, without the name.
insert into public.content_reports (reporter_id, profile_id, reason)
  values ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b', 'spam');
delete from auth.users where id = 'a0000000-0000-0000-0000-00000000000a';
select results_eq(
  $$select reporter_id from public.content_reports where profile_id = 'b0000000-0000-0000-0000-00000000000b'$$,
  'values (null::uuid)', 'reports outlive the reporter');
select * from finish();
rollback;
