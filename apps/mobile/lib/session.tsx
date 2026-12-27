import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, use, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

/** `loading` until the Keychain has been read. */
export type SessionState = { status: "loading"; user: null } | { status: "out"; user: null } | { status: "in"; user: User };

const SessionContext = createContext<SessionState>({ status: "loading", user: null });

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading", user: null });
  const queries = useQueryClient();
  const lastUser = useRef<string | null>(null);

  useEffect(() => {
    // Runs straight away with the saved session, then on every sign-in, refresh and sign-out.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      // Someone else, or nobody: nothing the last person loaded may stay.
      if (lastUser.current !== null && lastUser.current !== (user?.id ?? null)) queries.clear();
      lastUser.current = user?.id ?? null;
      setState(user ? { status: "in", user } : { status: "out", user: null });
    });
    return () => data.subscription.unsubscribe();
  }, [queries]);

  return <SessionContext value={state}>{children}</SessionContext>;
}

export const useSession = () => use(SessionContext);
/** Your profile id, or null when signed out. */
export const useViewerId = () => useSession().user?.id ?? null;
