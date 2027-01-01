"use server";

// Deleting your account on the website: type your username, sign in again,
// confirm. The deleting itself is in delete-account.ts, shared with the app.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getBasicProfile } from "@slopkins/core/profile/queries";
import { oauthUrl } from "../oauth";
import { loginPath } from "../return-path";
import { deleteAccount } from "./delete-account";
import { signedInRecently } from "./recent";
import { DELETE_ACCOUNT_COOKIE, DELETE_ACCOUNT_COOKIE_OPTIONS, DELETE_ACCOUNT_PAGE, DELETE_ACCOUNT_PATH } from "./shared";

export type DeleteState = { error?: string };

/** Step 1: checks the typed username, then sends them to sign in again. */
export async function startDeletingAccount(_: DeleteState, form: FormData): Promise<DeleteState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(loginPath(DELETE_ACCOUNT_PAGE));

  const typed = String(form.get("username") ?? "").trim().replace(/^@/, "").toLowerCase();
  const profile = await getBasicProfile(supabase, { id: user.id });
  if (!profile) return { error: "Couldn't load your account. Please try again." };
  if (typed !== profile.username.toLowerCase()) return { error: "That isn't your username." };

  // Whichever login the account has; either one, if it has both.
  const logins = user.identities?.map((identity) => identity.provider) ?? [];
  const link = await oauthUrl(logins.includes("apple") && !logins.includes("google") ? "apple" : "google", { chooseAccount: true });
  if ("error" in link) return link;
  (await cookies()).set(DELETE_ACCOUNT_COOKIE, user.id, DELETE_ACCOUNT_COOKIE_OPTIONS);
  redirect(link.url);
}

/** Step 2: deletes the account of whoever just signed in again, if it's the one they started with. */
export async function finishDeletingAccount(): Promise<DeleteState> {
  const supabase = await createClient();
  // Asks Supabase, rather than trusting the cookie's token alone.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(loginPath(DELETE_ACCOUNT_PAGE));
  const cookieStore = await cookies();
  const [{ data: claims }, { data: { session } }] = await Promise.all([supabase.auth.getClaims(), supabase.auth.getSession()]);
  if (cookieStore.get(DELETE_ACCOUNT_COOKIE)?.value !== user.id || !signedInRecently(claims?.claims)) {
    redirect(DELETE_ACCOUNT_PAGE); // starts over
  }

  // Supabase used up Apple's code itself, but the session it just made still
  // holds the tokens Apple gave for it.
  const grant = session?.provider_refresh_token
    ? { token: session.provider_refresh_token, kind: "refresh_token" as const }
    : session?.provider_token ? { token: session.provider_token, kind: "access_token" as const } : null;
  const failure = await deleteAccount(user, { client: "web", grant });
  if (failure) return { error: failure.error };

  // Without this the browser would look signed in until the token expires.
  await supabase.auth.signOut({ scope: "local" });
  for (const { name } of cookieStore.getAll()) cookieStore.delete({ name, path: DELETE_ACCOUNT_PATH });
  redirect("/account-deleted");
}

/** Changed your mind, or came back as someone else. */
export async function stopDeletingAccount() {
  (await cookies()).delete({ name: DELETE_ACCOUNT_COOKIE, path: DELETE_ACCOUNT_PATH });
  redirect("/profile");
}
