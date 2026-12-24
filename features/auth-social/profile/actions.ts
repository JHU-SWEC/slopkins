"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { validReferralCode } from "@slopkins/core/invites/code";
import { chooseUsername } from "@slopkins/core/profile/onboarding";
import { saveProfile } from "@slopkins/core/profile/writes";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { INVITE_PROMPT_COOKIE, REFERRAL_COOKIE } from "../invites/shared";
import { USERNAME_CHOSEN_COOKIE, USERNAME_CHOSEN_COOKIE_OPTIONS } from "./shared";

export type EditProfileState = { error?: string };

export async function updateProfile(
  _prevState: EditProfileState,
  formData: FormData,
): Promise<EditProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) redirect("/login");

  const field = (name: string) => String(formData.get(name) ?? "");
  const { error } = await saveProfile({ supabase, userId: user.id }, {
    username: field("username"),
    displayName: field("display_name"),
    avatarPath: field("avatar_path"),
    // The form only shows (and sends) the rest once the profile-page migration is applied.
    details: field("details_ready") === "1" ? { grade: field("grade"), major: field("major"), bio: field("bio") } : undefined,
  });
  if (error) return { error };
  redirect("/profile");
}

/** /welcome: a new account picks its username before using the app. */
export async function pickUsername(_prevState: EditProfileState, formData: FormData): Promise<EditProfileState> {
  const supabase = await createClient();
  // The whole account: its Google or Apple name becomes the display name.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cookieStore = await cookies();
  const referral = cookieStore.get(REFERRAL_COOKIE)?.value;
  const result = await chooseUsername(
    supabase, user, String(formData.get("username") ?? ""), validReferralCode(referral) ? referral : null);
  if (result.error !== undefined) return { error: result.error };

  cookieStore.set(USERNAME_CHOSEN_COOKIE, user.id, USERNAME_CHOSEN_COOKIE_OPTIONS);
  if (result.justNamed) {
    cookieStore.delete(REFERRAL_COOKIE); // credited
    // First time in: the feed opens with the invite prompt.
    cookieStore.set(INVITE_PROMPT_COOKIE, user.id, USERNAME_CHOSEN_COOKIE_OPTIONS);
  }
  redirect("/feed", RedirectType.replace);
}
