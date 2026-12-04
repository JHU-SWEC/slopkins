-- A profile display flag, not an authorization role. Existing profile update
-- grants are column-scoped, so authenticated users cannot set this themselves.
alter table public.profiles
  add column is_developer boolean not null default false;

update public.profiles
set is_developer = true
where username in (
  'mileszh05',
  'amyang',
  'shawnw',
  'kyleli75',
  'jeli',
  'leo',
  'mtp29',
  'lucaskohlmeyer07',
  'zophiashang',
  'jonathanxue'
);
