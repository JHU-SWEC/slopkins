-- Logging a meal from a phone: one call that saves the meal and its ranking
-- together (docs/ios-app-plan.md, "Logging a meal from a phone").
--
--   SK002  the plates above and below aren't neighbors anymore
--   SK003  over the daily limit
--   23505  this client_id was already used, by a post that has been deleted

-- ------------------------------------------------------------
-- A phone that loses the reply sends the same client_id again and gets the
-- first meal back. Null for meals logged on the website.
-- ------------------------------------------------------------
alter table public.meals add column client_id uuid;
create unique index meals_user_id_client_id_key on public.meals (user_id, client_id) where client_id is not null;
grant select (client_id) on public.meals to anon, authenticated;
grant insert (client_id) on public.meals to authenticated;

-- Held until the transaction ends by everything that adds a meal or moves a plate.
create function private.lock_plate_list(p_user uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rank:' || p_user::text, 0));
$$;
revoke execute on function private.lock_plate_list(uuid) from public, anon, authenticated;

-- For log_and_rank_meal, which runs as the caller: only ever your own list.
create function private.lock_my_plate_list()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.lock_plate_list((select auth.uid()));
$$;
revoke execute on function private.lock_my_plate_list() from public, anon;
grant execute on function private.lock_my_plate_list() to authenticated;

-- ------------------------------------------------------------
-- Limits on new meals. On the table rather than in log_meal, because signed-in
-- users can also insert into meals directly. (They need to: log_meal runs as
-- the caller.)
-- ------------------------------------------------------------
create function private.check_new_meal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  -- Scripts with the secret key aren't limited.
  if v_user_id is null then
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
revoke execute on function private.check_new_meal() from public, anon, authenticated;

create trigger meals_check_new_meal
  before insert on public.meals
  for each row execute function private.check_new_meal();

-- ------------------------------------------------------------
-- log_meal, with a client id. The old version is dropped first: with both,
-- the website's call would match two functions and fail.
-- ------------------------------------------------------------
drop function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[], text);
create function public.log_meal(
  p_dining_hall_id bigint,
  p_meal public.meal_type,
  p_dish_ids bigint[],
  p_rank boolean default true,
  p_photo_path text default null,
  p_caption text default null,
  p_eaten_on date default null,
  p_tagged uuid[] default null,
  p_custom_title text default null,
  p_client_id uuid default null
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_meal_id bigint;
  v_today date := (now() at time zone 'America/New_York')::date;
  v_eaten_on date := coalesce(p_eaten_on, v_today);
  v_custom_title text := nullif(btrim(p_custom_title), '');
  v_first_day date := v_today - extract(dow from v_today)::int - 7;
begin
  if coalesce(cardinality(p_dish_ids), 0) = 0 then
    raise exception 'A meal needs at least one dish';
  end if;
  if v_eaten_on > v_today or v_eaten_on < v_first_day then
    raise exception 'Meals can be logged for last week and this week, up to today';
  end if;
  if v_custom_title is not null and char_length(v_custom_title) > 80 then
    raise exception 'A post title can be at most 80 characters';
  end if;
  if p_photo_path is not null
    and split_part(p_photo_path, '/', 1) <> (select auth.uid())::text then
    raise exception 'That photo belongs to someone else';
  end if;

  insert into public.meals (user_id, dining_hall_id, meal, photo_path, caption, eaten_on, custom_title, client_id)
  values (
    (select auth.uid()), p_dining_hall_id, p_meal, p_photo_path,
    nullif(btrim(p_caption), ''), v_eaten_on, v_custom_title, p_client_id
  )
  returning id into v_meal_id;

  insert into public.meal_dishes (meal_id, dish_id, rank_status)
  select v_meal_id, d.id,
    case when p_rank then 'pending'::public.rank_status else 'skipped'::public.rank_status end
  from public.dishes d where d.id = any (p_dish_ids);

  insert into public.meal_tags (meal_id, user_id)
  select v_meal_id, p.id
  from public.profiles p
  where p.id = any (coalesce(p_tagged, '{}')) and p.id <> (select auth.uid())
  order by array_position(p_tagged, p.id)
  limit 10;

  return v_meal_id;
end;
$$;
revoke execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[], text, uuid) from public, anon;
grant execute on function public.log_meal(bigint, public.meal_type, bigint[], boolean, text, text, date, uuid[], text, uuid) to authenticated;

-- ------------------------------------------------------------
-- rank_plate, the same as before plus the lock.
-- ------------------------------------------------------------
create or replace function public.rank_plate(p_meal_id bigint, p_sentiment public.sentiment, p_position integer, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_old_sentiment public.sentiment;
  v_ids bigint[];
begin
  if v_user_id is null then
    raise exception 'Not signed in';
  end if;

  -- One save at a time per person: two at once would both read the old order.
  perform private.lock_plate_list(v_user_id);

  if not exists (
    select 1 from public.meals
    where id = p_meal_id and user_id = v_user_id and deleted_at is null
  ) then
    raise exception 'Meal not found';
  end if;

  select sentiment into v_old_sentiment
  from public.plate_rankings
  where meal_id = p_meal_id;

  -- The group as it stands, best first, without this plate.
  select coalesce(array_agg(pr.meal_id order by pr.score desc), '{}')
  into v_ids
  from public.plate_rankings pr
  join public.meals m on m.id = pr.meal_id
  where pr.user_id = v_user_id
    and pr.sentiment = p_sentiment
    and pr.meal_id <> p_meal_id
    and m.deleted_at is null;

  if p_position < 0 or p_position > cardinality(v_ids) then
    raise exception 'Position % is outside a group of %', p_position, cardinality(v_ids);
  end if;

  v_ids := v_ids[1:p_position] || p_meal_id || v_ids[p_position + 1:];

  -- Temporary score at the top of the band; re-spread below.
  insert into public.plate_rankings (meal_id, user_id, sentiment, score, comment)
  values (p_meal_id, v_user_id, p_sentiment, public.sentiment_score(p_sentiment, 0, 1), p_comment)
  on conflict (meal_id) do update
  set sentiment = excluded.sentiment,
      score = excluded.score,
      comment = coalesce(excluded.comment, public.plate_rankings.comment),
      updated_at = now();

  update public.plate_rankings r
  set score = public.sentiment_score(p_sentiment, (u.ord - 1)::int, cardinality(v_ids))
  from unnest(v_ids) with ordinality as u (meal_id, ord)
  where r.meal_id = u.meal_id;

  -- The plate left its old group: close the gap.
  if v_old_sentiment is not null and v_old_sentiment <> p_sentiment then
    update public.plate_rankings r
    set score = public.sentiment_score(v_old_sentiment, (g.ord - 1)::int, g.n::int)
    from (
      select
        pr.meal_id,
        row_number() over (order by pr.score desc) as ord,
        count(*) over () as n
      from public.plate_rankings pr
      join public.meals m on m.id = pr.meal_id
      where pr.user_id = v_user_id
        and pr.sentiment = v_old_sentiment
        and m.deleted_at is null
    ) as g
    where r.meal_id = g.meal_id;
  end if;

  -- The plate is done: nothing in it is waiting in the rank queue anymore.
  -- Includes 'unrankable' rows on meals logged before plates could have sides.
  update public.meal_dishes
  set rank_status = 'ranked'
  where meal_id = p_meal_id and rank_status <> 'ranked';
end;
$$;

-- ------------------------------------------------------------
-- Logs a meal and ranks it between two plates, or does nothing at all.
-- p_above and p_below are the plates the comparisons ended between, null at
-- either end of the group. Runs as the caller, like log_meal, so tagging still
-- respects blocks.
-- ------------------------------------------------------------
create function public.log_and_rank_meal(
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
begin
  if v_user_id is null then
    raise exception 'Not signed in';
  end if;
  perform private.lock_my_plate_list();

  -- Sent before: the phone never heard back.
  if p_client_id is not null then
    select id into v_meal_id from public.meals where user_id = v_user_id and client_id = p_client_id;
    if found then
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
revoke execute on function public.log_and_rank_meal(bigint, public.meal_type, bigint[], public.sentiment, bigint, bigint, text, text, date, uuid[], text, uuid) from public, anon;
grant execute on function public.log_and_rank_meal(bigint, public.meal_type, bigint[], public.sentiment, bigint, bigint, text, text, date, uuid[], text, uuid) to authenticated;
