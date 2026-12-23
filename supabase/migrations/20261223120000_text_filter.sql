-- Refuses blocked words in everything people write that others can see:
-- captions, post titles, comments, ranking notes and profiles. It runs here so
-- the website, the iPhone app and every old version of it follow one rule.
--
-- The words aren't in this public repo: scripts/seed-blocked-terms.ts fills
-- the table. While the table is empty, nothing is refused.

create table public.blocked_terms (
  -- Lowercase words with single spaces, as private.plain_words writes them.
  term text primary key check (term ~ '^[[:alnum:]]+( [[:alnum:]]+)*$' and term = lower(term)),
  -- Reserved names ("admin"): only refused as a whole username or display name.
  names_only boolean not null default false,
  created_at timestamptz not null default now()
);

-- Users can't read the list or change it.
alter table public.blocked_terms enable row level security;
revoke all on public.blocked_terms from anon, authenticated;
grant select, insert, update, delete on public.blocked_terms to service_role;

-- "Two, WORDS!" -> "two words"
create function private.plain_words(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(lower(p_text), '[^[:alnum:]]+', ' ', 'g'));
$$;
revoke execute on function private.plain_words(text) from public, anon, authenticated;

-- Pass the columns to check as arguments. Runs as the owner, because users
-- can't read blocked_terms.
create function private.reject_blocked_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_column text;
  v_text text;
  v_words text;
begin
  foreach v_column in array tg_argv loop
    v_text := to_jsonb(new) ->> v_column;
    continue when v_text is null;
    -- Only text that changed: a post from before a word was added can still be
    -- deleted, re-ranked or have its photo removed.
    continue when tg_op = 'UPDATE' and to_jsonb(old) ->> v_column is not distinct from v_text;

    v_words := private.plain_words(v_text);
    if exists (
      select 1 from public.blocked_terms t
      where case
        when t.names_only then
          v_column in ('username', 'display_name') and replace(v_words, ' ', '') = replace(t.term, ' ', '')
        -- Whole words only, so "cumin" and "class" pass.
        else position(' ' || t.term || ' ' in ' ' || v_words || ' ') > 0
      end
    ) then
      raise exception 'That includes a word that isn''t allowed on Slopkins.' using errcode = 'SK001';
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function private.reject_blocked_text() from public, anon, authenticated;

create trigger meals_reject_blocked_text
  before insert or update of caption, custom_title on public.meals
  for each row execute function private.reject_blocked_text('caption', 'custom_title');

create trigger meal_comments_reject_blocked_text
  before insert or update of body on public.meal_comments
  for each row execute function private.reject_blocked_text('body');

create trigger plate_rankings_reject_blocked_text
  before insert or update of comment on public.plate_rankings
  for each row execute function private.reject_blocked_text('comment');

create trigger profiles_reject_blocked_text
  before insert or update of username, display_name, major, bio on public.profiles
  for each row execute function private.reject_blocked_text('username', 'display_name', 'major', 'bio');
