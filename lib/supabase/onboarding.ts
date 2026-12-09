import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlaceholderUsername } from "@/features/auth-social/profile/shared";
import type { Database } from "./database.types";

export function getOnboardingProfile(supabase: SupabaseClient<Database>, userId: string) {
  return supabase.from("profiles").select("username, display_name").eq("id", userId).maybeSingle();
}

export function hasChosenUsername(profile: { username: string } | null) {
  return Boolean(profile && !isPlaceholderUsername(profile.username));
}
