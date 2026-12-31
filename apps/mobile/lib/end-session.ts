// Ends the login on this phone. Kept apart from supabase.ts so it can be
// tested against the real supabase-js.

/** The part of `supabase.auth` this needs. */
export type LocalSignOut = { signOut(options: { scope: "local" }): Promise<unknown> };
/** The storage the Supabase client was given. */
export type SessionStorage = {
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<void>;
};

/**
 * `signOut({ scope: "local" })` usually removes the saved session even
 * offline, but not when the access token has expired: it tries to refresh it
 * first, and when that fails for want of a network (auth-js 2.118) it gives
 * up there, keeping the session and telling nobody. So if the session is still
 * saved afterwards, it's removed here, and a second sign-out, now with nothing
 * to refresh, clears the rest and sends SIGNED_OUT.
 */
export async function endSession(auth: LocalSignOut, storage: SessionStorage, key: string): Promise<void> {
  await auth.signOut({ scope: "local" }).catch(() => {});
  if ((await storage.getItem(key).catch(() => "unknown")) === null) return;
  await storage.removeItem(key).catch(() => {});
  await auth.signOut({ scope: "local" }).catch(() => {});
}
