// Every new account starts hidden, on a placeholder name. The website names it
// on the first visit (proxy.ts); someone who only has the app never visits, so
// the app does the same right after signing in, and tries again on each launch
// until it works.
import { getOnboardingProfile, giveDefaultUsername, hasChosenUsername } from "@slopkins/core/profile/onboarding";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { Welcome } from "@/components/welcome";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";
import { forgetInvite, readInvite } from "./invite";
import { clientAs, tryNaming, type NamingResult } from "./naming";
import { reloadPeople } from "./reload";
import { useSession } from "./session";
import { forgetAppleName, savedAppleName } from "./sign-in";
import { supabase } from "./supabase";

export function NameAccount() {
  const { user } = useSession();
  const queries = useQueryClient();
  const [welcome, setWelcome] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let result: NamingResult = "waiting";
    let busy = false;
    let gone = false;

    async function check() {
      if (busy || result !== "waiting" || !user) return;
      busy = true;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (gone || session?.user.id !== user.id) return;
        // Every request of this try goes as this account, even if they sign out halfway (naming.ts).
        const asThem = clientAs(SUPABASE_URL, SUPABASE_KEY, session.access_token);
        result = await tryNaming({
          hasUsername: async () => {
            const { data: profile, error } = await getOnboardingProfile(asThem, user.id);
            return error || !profile ? null : hasChosenUsername(profile);
          },
          name: async () => {
            const appleName = await savedAppleName(user);
            return giveDefaultUsername(
              asThem,
              { id: user.id, email: user.email, user_metadata: appleName ? { full_name: appleName } : user.user_metadata },
              await readInvite(),
            );
          },
          // An invite only counts while a new account is being named.
          forgetHeld: () => Promise.all([forgetAppleName(), forgetInvite()]),
          current: () => !gone,
        });
        if (result !== "just-named" || gone) return;
        void reloadPeople(queries);
        setWelcome(user.id);
      } catch {
        // Offline: the next launch or return to the app tries again.
      } finally {
        busy = false;
      }
    }

    void check();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      gone = true;
      listener.remove();
    };
    // A refreshed login gives a new user object for the same person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, queries]);

  // Belongs to one account: switching away drops it.
  if (!user || welcome !== user.id) return null;
  return <Welcome onDone={() => setWelcome(null)} />;
}
