"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_SEEN_COOKIE } from "./activity/shared";
import { DELETE_ACCOUNT_COOKIE, DELETE_ACCOUNT_PATH } from "./delete-account/shared";
import { REFERRAL_COOKIE } from "./invites/shared";
import { oauthUrl } from "./oauth";

// What the sign-in button shows if something goes wrong before reaching Google.
export type SignInState = { error?: string };

// Step 1 of "Continue with Google": ask Supabase for a Google sign-in link,
// then send the browser there. Google sends the user back to /auth/callback.
export async function signInWithGoogle(): Promise<SignInState> {
  const link = await oauthUrl("google");
  if ("error" in link) return link;
  redirect(link.url);
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVITY_SEEN_COOKIE);
  cookieStore.delete(REFERRAL_COOKIE);
  cookieStore.delete({ name: DELETE_ACCOUNT_COOKIE, path: DELETE_ACCOUNT_PATH });
  redirect("/");
}
