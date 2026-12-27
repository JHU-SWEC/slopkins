-- Files the weekly purge deletes (scripts/purge-photos.ts). Deleting a post or
-- its photo only hides it: the file stays at its public address until then.
--
--   * Meal photos whose post or photo was deleted at least 30 days ago. The
--     file has to be in that person's own folder and no other post may need
--     it, or deleting your post could remove someone else's photo.
--   * Photos in the folder of an account that no longer exists, a day later:
--     a login lasts up to an hour after its account is deleted, and uploads
--     don't check for one.
create function public.photos_to_purge(p_limit integer default 500)
returns table (bucket_id text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  cross join lateral (select split_part(o.name, '/', 1) as id) as folder
  where (
      o.bucket_id = 'meal-photos'
      and exists (
        select 1 from public.meals m
        where m.photo_path = o.name and m.user_id::text = folder.id
      )
      and not exists (
        select 1 from public.meals m
        where m.photo_path = o.name
          and coalesce(least(m.deleted_at, m.photo_deleted_at), 'infinity') > now() - interval '30 days'
      )
    ) or (
      o.bucket_id in ('avatars', 'meal-photos')
      -- Only folders named after a user id, not something the team put there.
      and folder.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and o.created_at < now() - interval '1 day'
      and not exists (select 1 from auth.users u where u.id::text = folder.id)
    )
  order by o.created_at
  limit least(p_limit, 1000);
$$;
revoke execute on function public.photos_to_purge(integer) from public, anon, authenticated;
grant execute on function public.photos_to_purge(integer) to service_role;
