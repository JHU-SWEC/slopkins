-- Text posts: something to say on the feed without logging a meal, like a
-- tweet. Text (up to 500 characters, the caption limit) and an optional photo.
--
-- They're rows in public.meals with kind = 'note', so likes, comments,
-- @mentions, notifications, reports, blocks, soft delete and feed paging all
-- work on them unchanged, and so does the limit of 30 a day. A note has no
-- dining hall, meal type or dishes, and can't be ranked or saved to Want to
-- Try. Counts of plates already skip notes: they join plate_rankings, which a
-- note never gets.

alter table public.meals
  add column kind text not null default 'plate' check (kind in ('plate', 'note'));

alter table public.meals alter column dining_hall_id drop not null;

-- A plate keeps its hall; a note has none, and needs some text or a photo. A
-- removed photo keeps its path, so it's photo_deleted_at that says it's gone.
alter table public.meals add constraint meals_kind_shape check (
  (kind = 'plate' and dining_hall_id is not null)
  or (kind = 'note' and dining_hall_id is null and meal is null
      and (nullif(btrim(caption), '') is not null or (photo_path is not null and photo_deleted_at is null)))
);

grant insert (kind) on public.meals to authenticated;

-- ============================================================
-- create_text_post: posts a note as the signed-in user
-- ============================================================

create function public.create_text_post(p_body text, p_photo_path text default null)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_body text := nullif(btrim(p_body), '');
  v_id bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in';
  end if;
  if v_body is null and p_photo_path is null then
    raise exception 'A post needs some text or a photo';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'A post can be at most 500 characters';
  end if;
  if p_photo_path is not null
    and split_part(p_photo_path, '/', 1) <> (select auth.uid())::text then
    raise exception 'That photo belongs to someone else';
  end if;

  insert into public.meals (user_id, kind, photo_path, caption)
  values ((select auth.uid()), 'note', p_photo_path, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.create_text_post(text, text) from public, anon;
grant execute on function public.create_text_post(text, text) to authenticated;

-- ============================================================
-- Notes can't be ranked, saved, or given dishes
-- ============================================================

create function private.reject_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.meals m where m.id = new.meal_id and m.kind = 'note') then
    raise exception 'Text posts can''t be %', tg_argv[0];
  end if;
  return new;
end;
$$;

revoke all on function private.reject_notes() from public;

create trigger plate_rankings_reject_notes
  before insert or update of meal_id on public.plate_rankings
  for each row execute function private.reject_notes('ranked');

create trigger saved_plates_reject_notes
  before insert or update of meal_id on public.saved_plates
  for each row execute function private.reject_notes('saved');

create trigger meal_dishes_reject_notes
  before insert or update of meal_id on public.meal_dishes
  for each row execute function private.reject_notes('given dishes');

-- ============================================================
-- Feed, profile and post responses: add each post's kind
-- (same as 20261205070600_custom_meal_titles.sql, plus 'kind')
-- ============================================================

create or replace function list_reads.attach_custom_titles(p_result jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(p_result, '{}'::jsonb) || jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(
        item.post || jsonb_build_object('customTitle', meal.custom_title, 'kind', coalesce(meal.kind, 'plate'))
        order by item.ordinality
      )
      from jsonb_array_elements(coalesce(p_result -> 'posts', '[]'::jsonb))
        with ordinality as item(post, ordinality)
      left join public.meals meal on meal.id = (item.post ->> 'id')::bigint
    ), '[]'::jsonb)
  )
$$;
