// Used by both server code and browser code, so nothing server-only here.
import type { Tables } from "@/lib/supabase/database.types";

export type Profile = Pick<
  Tables<"profiles">,
  "id" | "username" | "display_name" | "avatar_url" | "grade" | "major" | "bio" | "created_at"
> & { is_developer?: Tables<"profiles">["is_developer"]; profile_skin_enabled?: boolean };

export type ProfileData = {
  profile: Profile;
  followers: number;
  following: number;
  /** How many plates they have ranked. */
  plates: number;
};

// Columns from the team's initial schema: always there.
export const BASIC_PROFILE_COLUMNS = "id, username, display_name, avatar_url, created_at";
// Columns added by supabase/migrations/20261111190000_profile_page.sql.
export const DETAIL_PROFILE_COLUMNS = "grade, major, bio";

export const NO_DETAILS = { grade: null, major: null, bio: null } as const;

/** New accounts get a placeholder like "user_5acf5a3af2f7" until they pick one. */
export function isPlaceholderUsername(username: string) {
  return /^user_[0-9a-f]{12}$/.test(username);
}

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

/** "Amy.Yang7@gmail.com" -> "amyyang7". Empty if nothing usable is left. */
/**
 * A starting username from the display name ("Jane Doe" → "janedoe"),
 * falling back to the email's local part. "" if neither gives 3+ characters.
 */
export function suggestUsername(displayName: string | null | undefined, email?: string) {
  return usernameFrom(displayName ?? "") || usernameFrom((email ?? "").split("@")[0]);
}

function usernameFrom(text: string) {
  const base = text
    .normalize("NFKD") // "José" → "Jose" + accent mark, which the next line drops
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);
  return base.length >= 3 ? base : "";
}

export const GRADES = ["Freshman", "Sophomore", "Junior", "Senior", "Graduate", "Other"] as const;

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const DISPLAY_NAME_LIMIT = 50;
export const MAJOR_LIMIT = 80;
export const BIO_LIMIT = 300;

// profiles.avatar_url stores a path in the "avatars" bucket, like "<user id>/123.png".
export function avatarSrc(path: string | null): string | null {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${path}`;
}

/** The name to show big: display name if set, otherwise @username. */
export function shownName(profile: Pick<Profile, "display_name" | "username">) {
  return profile.display_name?.trim() || `@${profile.username}`;
}
