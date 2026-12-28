-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into storage.objects (bucket_id, name) values
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/1.jpg'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a//2.jpg'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/../3.jpg'),
  ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/x/y/4.jpg'),
  ('avatars', 'a0000000-0000-0000-0000-00000000000a/me.png'),
  ('avatars', 'a0000000-0000-0000-0000-00000000000ab/not-mine.png'),
  ('meal-photos', 'b0000000-0000-0000-0000-00000000000b/1.jpg'),
  ('plate-scan-models', 'a0000000-0000-0000-0000-00000000000a/model.bin');

select results_eq(
  $$select bucket_id, name from public.account_files('a0000000-0000-0000-0000-00000000000a')$$,
  $$values ('avatars', 'a0000000-0000-0000-0000-00000000000a/me.png'),
           ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/../3.jpg'),
           ('meal-photos', 'a0000000-0000-0000-0000-00000000000a//2.jpg'),
           ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/1.jpg'),
           ('meal-photos', 'a0000000-0000-0000-0000-00000000000a/x/y/4.jpg')$$,
  'every file in the account''s folders, by its real name');
select is((select count(*)::int from public.account_files('a0000000-0000-0000-0000-00000000000a', 2)), 2, 'in batches');
set local role authenticated;
select throws_ok($$select * from public.account_files('a0000000-0000-0000-0000-00000000000a')$$, '42501', null, 'not for users');
reset role;

select * from finish();
rollback;
