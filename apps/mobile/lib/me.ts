import { getBasicProfile } from "@slopkins/core/profile/queries";
import { useQuery } from "@tanstack/react-query";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

/** Your own username, name and photo. */
export function useMe() {
  const id = useViewerId();
  return useQuery({
    queryKey: ["me", id],
    queryFn: () => getBasicProfile(supabase, { id: id! }),
    enabled: id !== null,
  });
}
