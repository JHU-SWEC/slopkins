"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { INVITE_PROMPT_COOKIE, PROFILE_SKIN_ELIGIBILITY } from "./shared";

export async function dismissInvitePrompt() {
  (await cookies()).delete(INVITE_PROMPT_COOKIE);
}

export async function acknowledgeProfileSkin() {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return false;
  const { data, error } = await supabase.from("profiles").update({ profile_skin_seen: true })
    .eq("id", user.id).or(PROFILE_SKIN_ELIGIBILITY).select("id").maybeSingle();
  if (error || !data) return false;
  refresh();
  return true;
}

export async function setProfileSkin(enabled: boolean) {
  if (typeof enabled !== "boolean") return false;
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return false;
  const { data, error } = await supabase.from("profiles").update({ profile_skin_enabled: enabled })
    .eq("id", user.id).or(PROFILE_SKIN_ELIGIBILITY).select("id").maybeSingle();
  if (error || !data) return false;
  refresh();
  return true;
}
