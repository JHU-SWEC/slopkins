// The shared profile rules, plus what only the website needs: its cookies and
// its Supabase address. Used by both server code and browser code.
import { avatarSrc as avatarSrcAt } from "@slopkins/core/profile/shared";

export * from "@slopkins/core/profile/shared";

/**
 * Cookie the proxy sets (to the user's id) once it has seen they picked a
 * username, so it only asks the database once per browser. See lib/supabase/proxy.ts.
 */
export const USERNAME_CHOSEN_COOKIE = "slopkins_username_chosen";
export const USERNAME_CHOSEN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365, // a year
} as const;

/** Public URL for a profile photo, or null without one. */
export function avatarSrc(path: string | null): string | null {
  return avatarSrcAt(process.env.NEXT_PUBLIC_SUPABASE_URL!, path);
}
