-- Better matching for the text filter (20261223120000_text_filter.sql). It
-- only found a blocked word standing alone, so an "s", digits or an accent got
-- past it, and it refused dishes like "arroz negro". Same triggers, table and
-- SK001 error; each term now says how it matches.
--
-- Run scripts/seed-blocked-terms.ts again after this. Until then the terms
-- already in the table keep matching as whole words.
--
-- Spelling tricks ("b.a.d") still get through, and photos aren't checked.
-- Reports are the backstop.

alter table public.blocked_terms add column match text not null default 'word'
  -- word:          a whole word or phrase ("ass" blocks "ass", not "class")
  -- anywhere:      inside any word (only terms no ordinary word contains)
  -- name_exact:    usernames and display names only: the whole name ("admin")
  -- name_anywhere: usernames and display names only: inside the name ("xxslopkinsxx")
  -- allow:         ordinary words and dishes taken out before checking ("cumin")
  check (match in ('word', 'anywhere', 'name_exact', 'name_anywhere', 'allow'));
update public.blocked_terms set match = 'name_exact' where names_only;
alter table public.blocked_terms drop column names_only;
-- Text is compared as plain letters, so a term with anything else could never match.
delete from public.blocked_terms where term !~ '^[a-z]+( [a-z]+)*$';
alter table public.blocked_terms add constraint blocked_terms_plain check (term ~ '^[a-z]+( [a-z]+)*$');

-- "Two, WÖRDS99!" -> "two words": plain letters only, like name-rules.ts, so
-- an accent neither hides a word nor splits one ("crème" isn't "cr me").
create or replace function private.plain_words(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(regexp_replace(normalize(p_text, NFKD), '[\u0300-\u036f]', '', 'g')),
    '[^a-z]+', ' ', 'g'));
$$;

-- p_name adds the rules for usernames and display names.
create function private.has_blocked_term(p_text text, p_name boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_words text := ' ' || private.plain_words(p_text) || ' ';
  v_letters text;
  v_allowed text;
begin
  for v_allowed in select t.term from public.blocked_terms t where t.match = 'allow' loop
    v_words := replace(v_words, v_allowed, ' ');
  end loop;
  v_letters := replace(v_words, ' ', '');
  return exists (
    select 1 from public.blocked_terms t
    where case t.match
      when 'word' then strpos(v_words, ' ' || t.term || ' ') > 0
      when 'anywhere' then strpos(v_words, t.term) > 0
      when 'name_exact' then p_name and v_letters = replace(t.term, ' ', '')
      when 'name_anywhere' then p_name and strpos(v_letters, replace(t.term, ' ', '')) > 0
      else false
    end
  );
end;
$$;
revoke execute on function private.has_blocked_term(text, boolean) from public, anon, authenticated;

create or replace function private.reject_blocked_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_column text;
  v_text text;
begin
  foreach v_column in array tg_argv loop
    v_text := to_jsonb(new) ->> v_column;
    continue when v_text is null;
    -- Only text that changed: a post from before a word was added can still be
    -- deleted, re-ranked or have its photo removed.
    continue when tg_op = 'UPDATE' and to_jsonb(old) ->> v_column is not distinct from v_text;
    -- A new account's placeholder is random letters, and signing up must never fail.
    continue when v_column = 'username' and v_text ~ '^user_[0-9a-f]{12}$';

    if private.has_blocked_term(v_text, v_column in ('username', 'display_name')) then
      raise exception 'That includes a word that isn''t allowed on Slopkins.' using errcode = 'SK001';
    end if;
  end loop;
  return new;
end;
$$;
