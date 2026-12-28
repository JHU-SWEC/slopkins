-- report_content (20261208140000_blocks_and_reports.sql) with its daily cap
-- made to hold: a per-person lock before counting, and the count before the
-- target is looked up. Same signature, grants and messages.

create or replace function public.report_content(
  p_reason text,
  p_details text default null,
  p_meal_id bigint default null,
  p_comment_id bigint default null,
  p_profile_id uuid default null
)
returns table (report_id bigint, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target_owner uuid;
  new_id bigint;
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if num_nonnulls(p_meal_id, p_comment_id, p_profile_id) <> 1 then
    raise exception 'Pick one thing to report.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'other') then
    raise exception 'Pick a reason.' using errcode = '22023';
  end if;

  -- Keeps one account from flooding the team's inbox. The lock (held until
  -- the transaction ends) makes this person's other calls wait and then count
  -- this report; without it, many calls at once all saw 19 and all got in.
  -- Checked before the lookup, so past the cap nothing says which ids exist.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('report:' || me::text, 0));
  if (select count(*) from public.content_reports
      where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Try again tomorrow.' using errcode = '54000';
  end if;

  if p_meal_id is not null then
    select user_id into target_owner from public.meals where id = p_meal_id and deleted_at is null;
  elsif p_comment_id is not null then
    select user_id into target_owner from public.meal_comments where id = p_comment_id and deleted_at is null;
  else
    select id into target_owner from public.profiles where id = p_profile_id;
  end if;
  if target_owner is null then
    raise exception 'That couldn''t be found. It may have been deleted.' using errcode = '22023';
  end if;
  if target_owner = me then
    raise exception 'You can''t report your own posts.' using errcode = '22023';
  end if;

  insert into public.content_reports (reporter_id, meal_id, comment_id, profile_id, reason, details)
    values (me, p_meal_id, p_comment_id, p_profile_id, p_reason, nullif(btrim(p_details), ''))
    on conflict do nothing
    returning id into new_id;

  if new_id is not null then
    return query select new_id, true;
  else
    return query
      select r.id, false from public.content_reports r
      where r.reporter_id = me
        and r.meal_id is not distinct from p_meal_id
        and r.comment_id is not distinct from p_comment_id
        and r.profile_id is not distinct from p_profile_id;
  end if;
end;
$$;

revoke all on function public.report_content(text, text, bigint, bigint, uuid) from public, anon;
grant execute on function public.report_content(text, text, bigint, bigint, uuid) to authenticated;
