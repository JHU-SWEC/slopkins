-- The files in an account's own folders, for deleting the account
-- (features/auth-social/delete-account/delete-account.ts).
--
-- The server used to walk the folders with the Storage API's list, which cuts
-- names at each "/". Keys like "<id>//x.jpg" or "<id>/../x.jpg" pass the
-- upload policy and list as folders named "" or "..", and the walk then tried
-- to remove names that don't exist, so the account couldn't be deleted. This
-- reads the real names, which Storage then removes one by one.
create function public.account_files(p_user uuid, p_limit integer default 1000)
returns table (bucket_id text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id in ('avatars', 'meal-photos')
    and split_part(o.name, '/', 1) = p_user::text
  order by o.bucket_id, o.name collate "C"
  limit least(p_limit, 1000);
$$;
revoke execute on function public.account_files(uuid, integer) from public, anon, authenticated;
grant execute on function public.account_files(uuid, integer) to service_role;
