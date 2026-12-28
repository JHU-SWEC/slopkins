import type { SupabaseClient } from "@supabase/supabase-js";
import { nameProblem, withoutInvisible } from "./name-rules";
import {
  DISPLAY_NAME_LIMIT,
  isPlaceholderUsername,
  USERNAME_PATTERN,
} from "./shared";
import { isBlockedText } from "../safety/text-filter";
import { firstChars } from "../text";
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
 * it a real one from the Google or Apple name ("Jane Doe" → @janedoe, or
 * @jane_doe, @jdoe… if that's taken), which people can change later in Edit
 * profile. Naming the account also credits the referral and follows the starter
 * accounts (complete_profile_onboarding and its trigger).
 *
 * `named` is true once the account has a real username; `justNamed` only when
 * this call gave it one.
 */
export async function giveDefaultUsername(
  supabase: SupabaseClient<Database>,
  user: NewUser,
  referralCode: string | null,
): Promise<{ named: boolean; justNamed: boolean }> {
  const given = user.user_metadata?.full_name ?? user.user_metadata?.name;
  const realName = typeof given === "string" ? usableName(given) : "";
  const ideas = usernameIdeas(realName, user.email);
  const displayName = nameProblem(realName, "display name") ? "" : realName;

  const result = await claimUsername(supabase, user.id, ideas, displayName, referralCode);
  // The database refused a word that name-rules let through. Without a name the
  // account would stay hidden for good, so use one that always passes.
  if (result === "blocked") {
    const plain = await claimUsername(supabase, user.id, [FALLBACK], FALLBACK, referralCode);
    return plain === "blocked" ? { named: false, justNamed: false } : plain;
  }
  return result;
}

/** Takes the first name nobody has. Without a display name, the username is shown. */
async function claimUsername(
  supabase: SupabaseClient<Database>,
  userId: string,
  names: string[],
  displayName: string,
  referralCode: string | null,
): Promise<{ named: boolean; justNamed: boolean } | "blocked"> {
  // Names already taken, so the first try usually works. The names are only
  // letters and _, so they're safe in this filter.
  const { data } = await supabase.from("profiles").select("username")
    .or(`username.in.(${names.join(",")}),username.like.${names[0]}*`);
  const taken = new Set((data ?? []).map((profile) => profile.username));

  for (const username of candidates(names, taken)) {
    const { data: completed, error } = await supabase.rpc("complete_profile_onboarding", {
      p_username: username,
      p_display_name: displayName || username,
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
  return { named: false, justNamed: false }; // tried again on the next visit
}

/** A few free names to try: the ideas, and only when they're all taken, the best one with the next number (janedoe2). */
function* candidates(names: string[], taken: Set<string>) {
  let left = 5;
  for (const name of names) if (!taken.has(name) && left-- > 0) yield name;
  for (let n = 2; left > 0; n++) {
    const suffix = String(n);
    const name = names[0].slice(0, 20 - suffix.length) + suffix; // usernames are at most 20 characters
    if (!taken.has(name) && left-- > 0) yield name;
  }
}

const FALLBACK = "diner";

/**
 * A Google or Apple name to show: without invisible characters, at most
 * DISPLAY_NAME_LIMIT characters (never half an emoji), and "" for one that's
 * only invisible characters or an email address (Apple can send the relay
 * address as the name).
 */
function usableName(given: string) {
  const name = firstChars(withoutInvisible(given).trim(), DISPLAY_NAME_LIMIT).trim();
  return /^\S+@\S+$/.test(name) ? "" : name;
}

/** Usernames made from their name, or else their email, best first: janedoe, jane_doe, jdoe… Never with numbers. */
export function usernameIdeas(realName: string, email?: string): string[] {
  const fromName = ideasFrom(realName);
  if (fromName.length > 0) return fromName;
  const fromEmail = email && !APPLE_RELAY.test(email) ? ideasFrom(email.split(/[@+]/)[0]) : [];
  return fromEmail.length > 0 ? fromEmail : [FALLBACK];
}

function ideasFrom(text: string) {
  const words = text
    .normalize("NFKD") // "José" → "Jose" + an accent mark, dropped below
    .toLowerCase()
    .split(/[\s._-]+/)
    .map((word) => word.replace(/[^a-z]/g, ""))
    .filter(Boolean);
  if (words.length === 0) return [];
  const first = words[0];
  const last = words[words.length - 1];
  const ideas = words.length === 1 ? [first] : [
    words.join(""), words.join("_"), first + last, `${first}_${last}`, first[0] + last, first + last[0], last + first, `${last}_${first}`,
  ];
  return [...new Set(ideas)].filter((idea) => USERNAME_PATTERN.test(idea) && !nameProblem(idea, "username"));
}
