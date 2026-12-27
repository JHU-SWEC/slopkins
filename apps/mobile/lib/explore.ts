import { getWeeklyAwards, searchDishes } from "@slopkins/core/dining/queries";
import { getRankedToday } from "@slopkins/core/ranking/queries";
import { getActiveProfiles, getLeaderboard, searchProfiles } from "@slopkins/core/social/queries";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

const STALE = 5 * 60_000;

/** What Explore shows before you type. */
export function useDiscover() {
  const viewer = useViewerId();
  return {
    awards: useQuery({ queryKey: ["explore", "awards"], queryFn: () => getWeeklyAwards(supabase), staleTime: STALE }),
    today: useQuery({ queryKey: ["explore", "today", viewer], queryFn: () => getRankedToday(supabase) }),
    leaderboard: useQuery({ queryKey: ["explore", "leaderboard", viewer], queryFn: () => getLeaderboard(supabase), staleTime: STALE }),
    suggested: useQuery({ queryKey: ["explore", "suggested", viewer], queryFn: () => getActiveProfiles(supabase, viewer), staleTime: STALE }),
  };
}

export function useSearch(typed: string) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["explore", "search", viewer, typed.toLowerCase()],
    queryFn: async () => {
      const [people, dishes] = await Promise.all([
        searchProfiles(supabase, typed, viewer, { orThrow: true }), searchDishes(supabase, typed, 25, { orThrow: true }),
      ]);
      return { people, dishes };
    },
    enabled: typed !== "",
    placeholderData: keepPreviousData,
  });
}
