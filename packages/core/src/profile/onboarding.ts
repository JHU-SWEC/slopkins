import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { blockedTextMessage, isBlockedText } from "../safety/text-filter";
import { nameProblem, usernameProblem } from "./name-rules";
import { DISPLAY_NAME_LIMIT, isPlaceholderUsername } from "./shared";
import { saveError } from "./writes";

// Signup creates a hidden profile with a placeholder "user_…" name. Nobody
// gets past the "Pick a username" screen without choosing a real one. That
// also credits the referral and follows the starter accounts
// (complete_profile_onboarding and its trigger).

type Client = SupabaseClient<Database>;

export function getOnboardingProfile(supabase: Client, userId: string) {
  return supabase.from("profiles").select("username, display_name").eq("id", userId).maybeSingle();
}

export function hasChosenUsername(profile: { username: string } | null) {
  return Boolean(profile && !isPlaceholderUsername(profile.username));
}

export type NewUser = {
  id: string;
  email?: string;
  /** The app passes the name Apple sent here, because it isn't in the account. */
  user_metadata?: { full_name?: unknown; name?: unknown };
};

function givenName({ user_metadata: given }: NewUser) {
  const name = given?.full_name ?? given?.name;
  return typeof name === "string" ? name.trim().slice(0, DISPLAY_NAME_LIMIT) : "";
}

/** Their name from Google or Apple, or "" without one we can show. */
export function accountName(user: NewUser) {
  const name = givenName(user);
  return nameProblem(name, "display name") ? "" : name;
}

// "Hide My Email" gives random letters and numbers, not a name.
const APPLE_RELAY = /@privaterelay\.appleid\.com$/i;

/** Usernames made from their name, or else their email, best first: janedoe, jane_doe, jdoe… Never with numbers. */
export function usernameIdeas(user: NewUser): string[] {
  const fromName = ideasFrom(givenName(user));
  if (fromName.length > 0 || !user.email || APPLE_RELAY.test(user.email)) return fromName;
  return ideasFrom(user.email.split(/[@+]/)[0]);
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
  return [...new Set(ideas)].filter((idea) => !usernameProblem(idea));
}

/** The first idea nobody has, to start the box with. "" if they're all taken. */
export async function suggestUsername(supabase: Client, user: NewUser): Promise<string> {
  const ideas = usernameIdeas(user);
  if (ideas.length === 0) return "";
  const { data } = await supabase.from("profiles").select("username").in("username", ideas);
  const taken = new Set(data?.map((profile) => profile.username));
  return ideas.find((idea) => !taken.has(idea)) ?? "";
}

/** Saves the username a new account picked. `justNamed` is false if it already had one, e.g. from another tab. */
export async function chooseUsername(
  supabase: Client,
  user: NewUser,
  typed: string,
  referralCode: string | null,
): Promise<{ error: string } | { error?: undefined; justNamed: boolean }> {
  const username = typed.trim().toLowerCase();
  const problem = usernameProblem(username);
  if (problem) return { error: problem };

  const save = (displayName: string) => supabase.rpc("complete_profile_onboarding", {
    p_username: username, p_display_name: displayName, p_referral_code: referralCode,
  });
  let { data: justNamed, error } = await save(accountName(user) || username);
  // The refused word may be in their Google or Apple name, which they can't change here.
  if (isBlockedText(error)) ({ data: justNamed, error } = await save(username));
  if (isBlockedText(error)) return { error: blockedTextMessage("Your username") };
  if (error) return { error: saveError(error.code, username, "your username") };
  if (justNamed) return { justNamed };

  // Nothing changed: already named, or the profile is missing.
  const { data: profile } = await getOnboardingProfile(supabase, user.id);
  return hasChosenUsername(profile) ? { justNamed: false } : { error: saveError(undefined, username, "your username") };
}
