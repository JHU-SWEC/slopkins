import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useViewerId } from "./session";
import type { Provider } from "./sign-in";
import { supabase } from "./supabase";

const loginsKey = (viewer: string | null) => ["logins", viewer];

/** Which logins open this account, asked live so one added on the website counts. */
export function useLogins() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: loginsKey(viewer),
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUserIdentities();
      if (error) throw error;
      return data.identities.map(({ provider }) => provider).filter((name): name is Provider => name === "apple" || name === "google");
    },
    enabled: viewer !== null,
  });
}

export function useReloadLogins() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: loginsKey(viewer) });
}
