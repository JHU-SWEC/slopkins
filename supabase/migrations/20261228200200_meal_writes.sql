-- Fixes to how meals are written (20261223130000_log_and_rank_meal.sql):
--
-- * Users can't hard-delete meals anymore. Nothing in the website or the app
--   did (posts are soft-deleted with soft_delete_meal), and a hard delete
--   took no lock, made room under the 30-a-day limit and freed a client id
--   for a second post. The secret key still can, e.g. deleting an account.
-- * soft_delete_meal takes the plate-list lock: deleting a post moves the
--   plates after it up one, so a save mustn't check its neighbors in between.
-- * private.check_new_meal leaves a row for someone else to RLS. Triggers run
--   before RLS's check, so it locked and counted the other person's meals and
--   could answer with their limit. It also lets a reused client id through to
--   the unique index.
-- * my_meal_by_client_id: your meal with that client id, deleted or not. The
--   server calls it when a retry fails before saving (the day has passed, the
--   menu is down), and log_and_rank_meal calls it so a retry of a deleted post
--   is 23505 ("already saved") instead of a list, day or limit error.

revoke delete on public.meals from authenticated;
drop policy "users delete their own meals" on public.meals;

create or replace function public.soft_delete_meal(p_meal_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    perform private.lock_plate_list((select auth.uid()));
  end if;
  update public.meals
  set deleted_at = now()
  where id = p_meal_id
    and user_id = (select auth.uid())
    and deleted_at is null;
  if not found then
    raise exception 'Meal not found';
  end if;
end;
$$;

create or replace function private.check_new_meal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  -- Scripts with the secret key aren't limited. A row for someone else is
  -- left to RLS, which refuses it after this trigger runs: checking it here
  -- would take their lock and answer with their daily count.
  if v_user_id is null or new.user_id is distinct from v_user_id then
    return new;
  end if;
  -- A client id this person already used, even on a deleted post: the
  -- unique index answers (23505, "already saved"), not the limits below.
  if new.client_id is not null and exists (
    select 1 from public.meals where user_id = v_user_id and client_id = new.client_id
  ) then
    return new;
  end if;

  -- Mirrors canLogOn in packages/core/src/dates.ts.
  if new.eaten_on > v_today or new.eaten_on < v_today - extract(dow from v_today)::int - 7 then
    raise exception 'Meals can be logged for last week and this week, up to today';
  end if;
  if new.photo_path is not null and split_part(new.photo_path, '/', 1) <> new.user_id::text then
    raise exception 'That photo belongs to someone else';
  end if;

  -- Counts deleted meals too, or deleting would reset the limit.
  perform private.lock_plate_list(new.user_id);
  if (
    select count(*) from public.meals
    where user_id = new.user_id and created_at > now() - interval '24 hours'
  ) >= 30 then
    raise exception 'You can log up to 30 meals a day.' using errcode = 'SK003';
  end if;
  return new;
end;
$$;

create function public.my_meal_by_client_id(p_client_id uuid)
returns table (meal_id bigint, deleted boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.deleted_at is not null
  from public.meals m
  where m.user_id = (select auth.uid()) and m.client_id = p_client_id;
$$;
revoke all on function public.my_meal_by_client_id(uuid) from public, anon;
grant execute on function public.my_meal_by_client_id(uuid) to authenticated;

-- As before, but the client id lookup sees deleted posts.
create or replace function public.log_and_rank_meal(
  p_dining_hall_id bigint,
  p_meal public.meal_type,
  p_dish_ids bigint[],
  p_sentiment public.sentiment,
  p_above bigint default null,
  p_below bigint default null,
  p_photo_path text default null,
  p_caption text default null,
  p_eaten_on date default null,
  p_tagged uuid[] default null,
  p_custom_title text default null,
  p_client_id uuid default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_ids bigint[];
  v_position int;
  v_meal_id bigint;
  v_deleted boolean;
begin
  if v_user_id is null then
    raise exception 'Not signed in';
  end if;
  perform private.lock_my_plate_list();

  -- Sent before: the phone never heard back. Deleted posts count too (RLS
  -- hides them here), so a retry after deleting is "already saved", never a
  -- list, day or limit error.
  if p_client_id is not null then
    select meal_id, deleted into v_meal_id, v_deleted from public.my_meal_by_client_id(p_client_id);
    if v_deleted then
      raise exception 'This meal was already saved, and its post has been deleted' using errcode = '23505';
    elsif v_meal_id is not null then
      return v_meal_id;
    end if;
  end if;

  -- The group as it stands, best first: the same list rank_plate uses.
  select coalesce(array_agg(pr.meal_id order by pr.score desc), '{}')
  into v_ids
  from public.plate_rankings pr
  join public.meals m on m.id = pr.meal_id
  where pr.user_id = v_user_id
    and pr.sentiment = p_sentiment
    and m.deleted_at is null;

  v_position := case when p_above is null then 0 else array_position(v_ids, p_above) end;
  if v_position is null or v_ids[v_position + 1] is distinct from p_below then
    raise exception 'Your list changed' using errcode = 'SK002';
  end if;

  v_meal_id := public.log_meal(
    p_dining_hall_id => p_dining_hall_id,
    p_meal => p_meal,
    p_dish_ids => p_dish_ids,
    p_photo_path => p_photo_path,
    p_caption => p_caption,
    p_eaten_on => p_eaten_on,
    p_tagged => p_tagged,
    p_custom_title => p_custom_title,
    p_client_id => p_client_id
  );
  perform public.rank_plate(v_meal_id, p_sentiment, v_position);
  return v_meal_id;
end;
$$;
