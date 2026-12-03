-- activity_seen: when you last opened your notifications, so the bell's badge
-- and the "New" section agree on every device you're signed in on. (Before
-- this it was a browser cookie, so your phone and laptop each kept their own.)
-- Private: only you can read or change yours. A table of its own rather than
-- a profiles column because profiles are readable by everyone.

create table public.activity_seen (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);

alter table public.activity_seen enable row level security;

revoke all on public.activity_seen from anon, authenticated;
grant select on public.activity_seen to authenticated;
-- Writes only through mark_activity_seen() below, which always stamps now().
grant insert (user_id), update (seen_at) on public.activity_seen to authenticated;

create policy "users read their own activity_seen" on public.activity_seen
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users create their own activity_seen" on public.activity_seen
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "users update their own activity_seen" on public.activity_seen
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Record that the signed-in user just opened their notifications. Returns the
-- previous time (null on the first visit), so the caller can still highlight
-- what's new on this visit.
create or replace function public.mark_activity_seen()
returns timestamptz
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  previous timestamptz;
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  select s.seen_at into previous from public.activity_seen s where s.user_id = (select auth.uid());
  insert into public.activity_seen (user_id) values ((select auth.uid()))
  on conflict (user_id) do update set seen_at = now();
  return previous;
end;
$$;

revoke all on function public.mark_activity_seen() from public;
grant execute on function public.mark_activity_seen() to authenticated;
