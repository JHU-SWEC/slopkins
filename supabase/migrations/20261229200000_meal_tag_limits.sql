-- Tags are limited to 10 a post and can't go to someone who has blocked you
-- (or whom you blocked), but only log_meal and set_meal_tags checked: the
-- insert policy on meal_tags lets a poster add rows directly, so one post could
-- tag any number of people and push a "tagged you" to each of them.
--
-- The table now enforces both. A tag for someone in a block with the poster is
-- skipped quietly, the same as the people log_meal already leaves out, so a
-- post never fails over it. An 11th tag is an error. A tag already on the post
-- passes, so set_meal_tags can keep the ten it has (it inserts them again with
-- on conflict do nothing, after this trigger).

create function private.check_new_meal_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select m.user_id into v_owner from public.meals m where m.id = new.meal_id;
  if v_owner is null then
    return new;
  end if;
  if private.blocked_between(v_owner, new.user_id) then
    return null;
  end if;
  if exists (select 1 from public.meal_tags t where t.meal_id = new.meal_id and t.user_id = new.user_id) then
    return new;
  end if;
  -- One at a time per post, so two at once can't both see room for the last tag.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meal_tags:' || new.meal_id::text, 0));
  if (select count(*) from public.meal_tags t where t.meal_id = new.meal_id) >= 10 then
    raise exception 'You can tag up to 10 people' using errcode = '54000';
  end if;
  return new;
end;
$$;

revoke all on function private.check_new_meal_tag() from public, anon, authenticated;

create trigger meal_tags_check_new
  before insert on public.meal_tags
  for each row execute function private.check_new_meal_tag();
