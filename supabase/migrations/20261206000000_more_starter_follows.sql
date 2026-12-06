-- Another starter account that new users follow at sign-up
-- (see 20261129120000_starter_follows.sql). Existing users are left as they are.
-- mtp29 is added in 20261206022240_expand_starter_follows.sql.
insert into private.starter_follows (profile_id)
select id
from public.profiles
where username = 'danielguo43'
on conflict do nothing;
