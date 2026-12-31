// Saving your profile, shared by the website's form and the app's screen.
import type { SupabaseClient } from "@supabase/supabase-js";
import { blockedTextMessage, isBlockedText } from "../safety/text-filter";
import { nameProblem, withoutInvisible } from "./name-rules";
import {
  BIO_LIMIT, DISPLAY_NAME_LIMIT, GRADES, isPlaceholderUsername, MAJOR_LIMIT, USERNAME_PATTERN,
} from "./shared";

export type ProfileEdit = {
  username: string;
  displayName: string;
  /** A path in the avatars bucket, inside your own folder. "" for no photo. */
  avatarPath: string;
  /** Left out when the form couldn't load them, so they aren't wiped. */
  details?: { grade: string; major: string; bio: string };
};

/** Checks everything first, with messages a person can act on, then saves. */
export async function saveProfile(
  { supabase, userId }: { supabase: SupabaseClient; userId: string },
  edit: ProfileEdit,
): Promise<{ error?: string }> {
  const username = edit.username.trim().toLowerCase();
  const displayName = edit.displayName.trim();
  const avatarPath = edit.avatarPath.trim();

  const nameError = checkNames(username, displayName);
  if (nameError) return { error: nameError };
  const details = edit.details && {
    grade: edit.details.grade || null, major: edit.details.major.trim() || null, bio: edit.details.bio.trim() || null,
  };
  if (details?.grade && !(GRADES as readonly string[]).includes(details.grade)) return { error: "Pick a grade from the list." };
  if (details?.major && details.major.length > MAJOR_LIMIT) return { error: `Major must be ${MAJOR_LIMIT} characters or fewer.` };
  if (details?.bio && details.bio.length > BIO_LIMIT) return { error: `Bio must be ${BIO_LIMIT} characters or fewer.` };

  // Only accept photos uploaded into this user's own folder: "<user id>/<file>".
  if (avatarPath && !new RegExp(`^${userId}/[A-Za-z0-9._-]+$`).test(avatarPath)) {
    return { error: "That profile picture couldn't be used. Try uploading it again." };
  }

  // The basics: photo, name, username. These columns always exist.
  const { error } = await supabase
    .from("profiles")
    .update({ username, display_name: displayName, avatar_url: avatarPath || null })
    .eq("id", userId);
  if (isBlockedText(error)) return { error: blockedTextMessage("Your username or display name") };
  if (error) return { error: saveError(error.code, username, "your profile") };

  if (!details) return {};
  const saved = await supabase.from("profiles").update(details).eq("id", userId);
  if (isBlockedText(saved.error)) return { error: `Saved your name and photo. ${blockedTextMessage("Your major or bio")}` };
  return saved.error ? { error: "Saved your name and photo, but couldn't save the rest." } : {};
}

// Rules for usernames and display names, with messages a person can act on.
function checkNames(username: string, displayName: string): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return "Usernames are 3–20 characters: lowercase letters, numbers, and _ only.";
  }
  // Looks like the automatic "user_5acf5a3af2f7" names, which mean "not picked yet".
  if (isPlaceholderUsername(username)) return "Pick a username of your own.";
  if (!withoutInvisible(displayName).trim()) return "Add a display name.";
  // No slurs, derogatory terms, or official-sounding names (see name-rules.ts).
  const problem = nameProblem(username, "username") ?? nameProblem(displayName, "display name");
  if (problem) return problem;
  if (displayName.length > DISPLAY_NAME_LIMIT) {
    return `Name must be ${DISPLAY_NAME_LIMIT} characters or fewer.`;
  }
  return null;
}

function saveError(code: string | undefined, username: string, what: string) {
  return code === "23505" // Postgres code for "already exists"
    ? `@${username} is taken. Try another username.`
    : `Couldn't save ${what}. Please try again.`;
}
