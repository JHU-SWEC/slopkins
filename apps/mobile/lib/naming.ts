// One try at naming a new account (account-name.tsx), apart so it can be
// tested. Naming takes a few requests in a row; someone can sign out, and
// someone else sign in, before they're done.
import type { Database } from "@slopkins/core/database.types";
import { createClient } from "@supabase/supabase-js";

export type NamingResult = "waiting" | "named" | "just-named";

export type NamingSteps = {
  /** Whether the account already has a real username. Null if that couldn't be checked. */
  hasUsername(): Promise<boolean | null>;
  name(): Promise<{ named: boolean; justNamed: boolean }>;
  /** Drops the held invite and Apple name, now used. */
  forgetHeld(): Promise<unknown>;
  /** Still the person this try started for. */
  current(): boolean;
};

/** `waiting`: try again later. What's held on the phone is forgotten only while the same person is signed in. */
export async function tryNaming(steps: NamingSteps): Promise<NamingResult> {
  const hasUsername = await steps.hasUsername();
  if (hasUsername === null) return "waiting";
  let result: NamingResult = "named";
  if (!hasUsername) {
    const { named, justNamed } = await steps.name();
    if (!named) return "waiting";
    result = justNamed ? "just-named" : "named";
  }
  // Someone else may have saved their own invite or Apple name since.
  if (steps.current()) await steps.forgetHeld();
  return result;
}

/**
 * A client that speaks only as the holder of `accessToken`, whoever signs in
 * meanwhile, so a try for one account can't name the next one (the database
 * names whoever is asking). It has no `auth` of its own.
 */
export const clientAs = (url: string, key: string, accessToken: string) =>
  createClient<Database>(url, key, { accessToken: async () => accessToken });
