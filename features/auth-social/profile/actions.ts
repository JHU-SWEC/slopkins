"use server";

import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { saveProfile } from "@slopkins/core/profile/writes";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export type EditProfileState = { error?: string };

export async function updateProfile(
  _prevState: EditProfileState,
  formData: FormData,
): Promise<EditProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) redirect(loginPath("/profile/edit"));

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
