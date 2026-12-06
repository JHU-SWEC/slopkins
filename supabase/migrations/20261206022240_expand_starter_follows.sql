-- Extend the signup defaults by profile ID. Existing follows are unaffected.
insert into private.starter_follows (profile_id)
select id
from public.profiles
where username in (
  'jonathanxue',
  'lucaskohlmeyer07',
  'zophiashang',
  'mtp29',
  'leo',
  'shawnw'
)
on conflict (profile_id) do nothing;
