-- Text filter (docs/ios-app-plan.md, work item 3): blocked words are refused
-- in every text field other people can see, in the database, so the website,
-- the app and every app version follow the same rule.
--
-- Fields: meals.caption and custom_title, meal_comments.body,
-- plate_rankings.comment, and profiles.username, display_name, major and bio.
--
-- - A field is checked only when its text changes, so older posts holding a
--   blocked word can still be deleted, re-ranked and edited.
-- - A refusal raises SQLSTATE SK001; both clients turn it into a message.
-- - The words live in private.blocked_terms, which users can't read, so they
--   never appear in this public repo. scripts/seed-blocked-terms.ts fills it
--   from the `obscenity` list name-rules.ts already uses. Until it's seeded
--   the filter lets everything through.
-- - Spelling tricks ("b.a.d") still get through, and photos aren't checked.
--   Reports are the backstop.

create table private.blocked_terms (
  -- Lowercase letters, words separated by single spaces.
  term text primary key check (term ~ '^[a-z]+( [a-z]+)*$'),
  -- word:          a whole word or phrase ("ass" blocks "ass", not "class")
  -- anywhere:      inside any word (only terms no ordinary word contains)
  -- name_exact:    usernames and display names only: the whole name, letters only ("admin")
  -- name_anywhere: usernames and display names only: anywhere in the letters ("xxslopkinsxx")
  -- allow:         ordinary words removed before checking ("cumin")
  match text not null check (match in ('word', 'anywhere', 'name_exact', 'name_anywhere', 'allow'))
);

alter table private.blocked_terms enable row level security;
revoke all on private.blocked_terms from public, anon, authenticated;

-- True if the text holds a blocked term. p_name adds the name-only rules.
create function private.has_blocked_term(p_text text, p_name boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_text text;
  v_letters text;
  v_allowed text;
begin
  if p_text is null or btrim(p_text) = '' then
    return false;
  end if;
  -- "Bädwörd" -> "badword", wide "ｗｏｒｄ" -> "word", like name-rules.ts, so an
  -- accent neither hides a word nor splits one ("crème" isn't "cr me").
  v_text := lower(regexp_replace(normalize(p_text, NFKD), '[\u0300-\u036f]', '', 'g'));
  -- " big word 99!" -> " big word ": words padded by spaces for whole-word matches.
  v_text := ' ' || btrim(regexp_replace(v_text, '[^a-z]+', ' ', 'g')) || ' ';
  -- After the spacing is cleaned up, so "Arroz-Negro" matches "arroz negro".
  for v_allowed in select term from private.blocked_terms where match = 'allow' loop
    v_text := replace(v_text, v_allowed, ' ');
  end loop;
  v_letters := replace(v_text, ' ', '');
  return exists (
    select 1 from private.blocked_terms t
    where (t.match = 'word' and strpos(v_text, ' ' || t.term || ' ') > 0)
       or (t.match = 'anywhere' and strpos(v_text, t.term) > 0)
       or (p_name and t.match = 'name_exact' and v_letters = replace(t.term, ' ', ''))
       or (p_name and t.match = 'name_anywhere' and strpos(v_letters, replace(t.term, ' ', '')) > 0)
  );
end;
$$;

revoke all on function private.has_blocked_term(text, boolean) from public, anon, authenticated;

-- Trigger: checks each column named in its arguments, when its text changed.
create function private.filter_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_column text;
begin
  foreach v_column in array tg_argv loop
    continue when v_old is not null and (v_new ->> v_column) is not distinct from (v_old ->> v_column);
    -- The automatic "user_5acf5a3af2f7" placeholder names are always fine.
    continue when v_column = 'username' and (v_new ->> v_column) ~ '^user_[0-9a-f]{12}$';
    if private.has_blocked_term(v_new ->> v_column, v_column in ('username', 'display_name')) then
      raise exception 'That has a word that isn''t allowed on Slopkins'
        using errcode = 'SK001', column = v_column;
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function private.filter_text() from public, anon, authenticated;

create trigger meals_filter_text
  before insert or update of caption, custom_title on public.meals
  for each row execute function private.filter_text('caption', 'custom_title');

create trigger meal_comments_filter_text
  before insert or update of body on public.meal_comments
  for each row execute function private.filter_text('body');

create trigger plate_rankings_filter_text
  before insert or update of comment on public.plate_rankings
  for each row execute function private.filter_text('comment');

-- Updates only: a new account's row holds just the placeholder name; its real
-- name is set (and checked) by complete_profile_onboarding.
create trigger profiles_filter_text
  before update of username, display_name, major, bio on public.profiles
  for each row execute function private.filter_text('username', 'display_name', 'major', 'bio');

-- Replaces the whole list. For scripts/seed-blocked-terms.ts (secret key only).
create function public.replace_blocked_terms(p_terms jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from private.blocked_terms where true;
  insert into private.blocked_terms (term, match)
  select distinct on (e ->> 'term') e ->> 'term', e ->> 'match'
  from jsonb_array_elements(p_terms) e;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.replace_blocked_terms(jsonb) from public, anon, authenticated;
grant execute on function public.replace_blocked_terms(jsonb) to service_role;
