-- The Explore leaderboard: who ranked the most plates, all time or since a
-- given moment (today's starts at midnight in Baltimore). Counting happens
-- here so the app gets back only the top rows, instead of reading every
-- plate and counting them itself.
--
-- Runs as the caller, so the usual rules apply: plates on deleted or
-- reported meals and from blocked people drop out (meals and plate_rankings
-- RLS), and so do profiles still on a placeholder username. On a tie, whoever
-- reached that count first comes first.

create function public.get_plate_leaderboard(p_since timestamptz default null, p_limit int default 5)
returns table (id uuid, username text, display_name text, avatar_url text, plates int)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url, count(*)::int as plates
  from public.plate_rankings pr
  join public.meals m on m.id = pr.meal_id
  join public.profiles p on p.id = pr.user_id
  where (p_since is null or pr.created_at >= p_since)
    and p.username !~ '^user_[0-9a-f]{12}$'
  group by p.id
  order by count(*) desc, max(pr.created_at), p.id
  limit least(greatest(coalesce(p_limit, 5), 1), 50);
$$;

revoke all on function public.get_plate_leaderboard(timestamptz, int) from public;
grant execute on function public.get_plate_leaderboard(timestamptz, int) to anon, authenticated;

-- Today's board (and Explore's "plates this week") filter plates by when they
-- were ranked.
create index plate_rankings_created_at_idx on public.plate_rankings (created_at);
