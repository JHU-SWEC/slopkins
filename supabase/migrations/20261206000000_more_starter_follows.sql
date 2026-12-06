-- Two more starter accounts that new users follow at sign-up
-- (see 20261129120000_starter_follows.sql). Existing users are left as they are.
insert into private.starter_follows (profile_id)
select id
from public.profiles
where username in ('mtp29', 'danielguo43')
on conflict do nothing;
