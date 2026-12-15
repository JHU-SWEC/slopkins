-- Feedback: "Send feedback" in the More menu. Anyone can send a note
-- (signed in or not); the team reads them in the Supabase dashboard, and the
-- server also emails each one. Nobody can read feedback through the API.

create table public.feedback (
  id bigint generated always as identity primary key,
  -- Null when sent signed out.
  user_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  -- The page it was sent from, e.g. /dining/ffc.
  page text check (char_length(page) <= 200),
  created_at timestamptz not null default now()
);
create index feedback_created_at_idx on public.feedback (created_at desc);
create index feedback_user_idx on public.feedback (user_id, created_at) where user_id is not null;

alter table public.feedback enable row level security;
-- No grants: people send through send_feedback.
revoke all on public.feedback from anon, authenticated;

-- Saves one note and returns its id. Limits keep the team's inbox sane:
-- 10 a day per account, and 30 an hour from everyone signed out together.
create function public.send_feedback(p_body text, p_page text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  note text := btrim(coalesce(p_body, ''));
  new_id bigint;
begin
  if note = '' then
    raise exception 'Write something first.' using errcode = '22023';
  end if;
  if char_length(note) > 2000 then
    raise exception 'Keep it under 2000 characters.' using errcode = '22023';
  end if;

  if me is not null then
    if (select count(*) from public.feedback
        where user_id = me and created_at > now() - interval '1 day') >= 10 then
      raise exception 'You''ve sent a lot of feedback today. Try again tomorrow.' using errcode = '54000';
    end if;
  elsif (select count(*) from public.feedback
         where user_id is null and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too much feedback right now. Try again later, or log in.' using errcode = '54000';
  end if;

  insert into public.feedback (user_id, body, page)
    values (me, note, nullif(left(btrim(p_page), 200), ''))
    returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.send_feedback(text, text) from public;
grant execute on function public.send_feedback(text, text) to anon, authenticated;
