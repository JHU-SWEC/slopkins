import type { SupabaseClient } from "@supabase/supabase-js";
import { nameProblem } from "./name-rules";
import {
  DISPLAY_NAME_LIMIT,
  isPlaceholderUsername,
  suggestUsername,
} from "./shared";
import { isBlockedText } from "../safety/text-filter";
import type { Database } from "../database.types";

export function getOnboardingProfile(supabase: SupabaseClient<Database>, userId: string) {
  return supabase.from("profiles").select("username, display_name").eq("id", userId).maybeSingle();
}

export function hasChosenUsername(profile: { username: string } | null) {
  return Boolean(profile && !isPlaceholderUsername(profile.username));
}

type NewUser = {
  id: string;
  email?: string;
  /** The app passes the name Apple sent here, because it isn't in the account. */
  user_metadata?: { full_name?: unknown; name?: unknown };
};

// "Hide My Email" gives random letters and numbers, not a name.
const APPLE_RELAY = /@privaterelay\.appleid\.com$/i;

/**
 * Signup creates a hidden profile with a placeholder "user_…" name. This gives
 * it a real one from the Google or Apple name ("Jane Doe" → @janedoe, then @janedoe2,
 * …), which people can change later in Edit profile. Naming the account also
 * credits the referral and follows the starter accounts
 * (complete_profile_onboarding and its trigger).
 *
 * `named` is true once the account has a real username; `justNamed` only when
 * this call gave it one.
 */
export async function giveDefaultUsername(
  supabase: SupabaseClient<Database>,
  user: NewUser,
  referralCode: string | null,
): Promise<{ named: boolean; justNamed: boolean }> {
  const googleName = user.user_metadata?.full_name ?? user.user_metadata?.name;
  const realName = typeof googleName === "string" ? googleName.trim().slice(0, DISPLAY_NAME_LIMIT) : "";
  const base = usableUsername(suggestUsername(realName)) ||
    usableUsername(suggestUsername(null, APPLE_RELAY.test(user.email ?? "") ? undefined : user.email)) ||
    "diner";
  const displayName = realName && !nameProblem(realName, "display name") ? realName : base;

  const result = await claimUsername(supabase, user.id, base, displayName, referralCode);
  // The database refused a word that name-rules let through. Without a name the
  // account would stay hidden for good, so use one that always passes.
  if (result === "blocked") {
    const plain = await claimUsername(supabase, user.id, "diner", "diner", referralCode);
    return plain === "blocked" ? { named: false, justNamed: false } : plain;
  }
  return result;
}

async function claimUsername(
  supabase: SupabaseClient<Database>,
  userId: string,
  base: string,
  displayName: string,
  referralCode: string | null,
): Promise<{ named: boolean; justNamed: boolean } | "blocked"> {
  // Names already taken that start with the base, so the first try usually works.
  const escaped = base.replace(/[\\%_]/g, "\\$&");
  const { data: taken } = await supabase.from("profiles").select("username").like("username", `${escaped}%`);
  const takenNames = new Set((taken ?? []).map((p) => p.username));

  for (const username of candidates(base, takenNames)) {
    const { data: completed, error } = await supabase.rpc("complete_profile_onboarding", {
      p_username: username,
      p_display_name: displayName,
      p_referral_code: referralCode,
    });
    if (error?.code === "23505") continue; // someone took it a moment ago
    if (isBlockedText(error)) return "blocked";
    if (error) return { named: false, justNamed: false };
    if (completed) return { named: true, justNamed: true };
    // Already named, e.g. by another request at the same moment.
    const { data: profile } = await getOnboardingProfile(supabase, userId);
    return { named: hasChosenUsername(profile), justNamed: false };
  }
  return { named: false, justNamed: false };
}

function usableUsername(name: string) {
  return name && !isPlaceholderUsername(name) && !nameProblem(name, "username") ? name : "";
}

// janedoe, janedoe2 … janedoe99 (skipping known-taken ones), then a few random
// numbers in case several people sign up with the same name at once.
function* candidates(base: string, taken: Set<string>) {
  let tries = 0;
  for (let n = 1; n < 100 && tries < 3; n++) {
    const name = withNumber(base, n === 1 ? "" : String(n));
    if (taken.has(name)) continue;
    tries++;
    yield name;
  }
  for (let i = 0; i < 3; i++) {
    yield withNumber(base, String(1000 + Math.floor(Math.random() * 9000)));
  }
}

// Usernames are at most 20 characters, so trim the base to fit the number.
function withNumber(base: string, suffix: string) {
  return base.slice(0, 20 - suffix.length) + suffix;
}
