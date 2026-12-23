import { getRankedPlates } from "@slopkins/core/ranking/queries";
import { useQuery } from "@tanstack/react-query";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

/** Your ranked plates, best first. */
export function useRankedPlates() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["ranked-plates", viewer],
    queryFn: () => getRankedPlates(supabase, viewer!, { orThrow: true }),
    enabled: viewer !== null,
    staleTime: 0,
  });
}
