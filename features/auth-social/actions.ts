"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DELETE_ACCOUNT_COOKIE, DELETE_ACCOUNT_PATH } from "./delete-account/shared";
import { REFERRAL_COOKIE } from "./invites/shared";
import { oauthUrl, type OAuthProvider } from "./oauth";
import { RETURN_COOKIE, RETURN_COOKIE_OPTIONS, safeReturnPath } from "./return-path";

// What a sign-in button shows if something goes wrong before reaching Google or Apple.
export type SignInState = { error?: string };

// Step 1 of "Continue with Google": ask Supabase for a Google sign-in link,
// then send the browser there. Google sends the user back to /auth/callback.
// The form's `next` is the page to come back to (see return-path.ts).
export async function signInWithGoogle(_: SignInState, form: FormData): Promise<SignInState> {
  return signIn("google", form);
}

export async function signInWithApple(_: SignInState, form: FormData): Promise<SignInState> {
  return signIn("apple", form);
}

async function signIn(provider: OAuthProvider, form: FormData): Promise<SignInState> {
  const link = await oauthUrl(provider);
  if ("error" in link) return link;
  const cookieStore = await cookies();
  const next = safeReturnPath(form.get("next"));
  // Cleared when there's none, so an earlier try that was given up doesn't decide.
  if (next) cookieStore.set(RETURN_COOKIE, next, RETURN_COOKIE_OPTIONS);
  else cookieStore.delete(RETURN_COOKIE);
  redirect(link.url);
}

export async function logOut() {
  const supabase = await createClient();
  // Only this browser: other devices, and the iPhone app, stay signed in.
  await supabase.auth.signOut({ scope: "local" });
  const cookieStore = await cookies();
  cookieStore.delete(REFERRAL_COOKIE);
  cookieStore.delete({ name: DELETE_ACCOUNT_COOKIE, path: DELETE_ACCOUNT_PATH });
  redirect("/");
}
