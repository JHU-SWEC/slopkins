import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "@slopkins/core/database.types";
import { fail, type Failure } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { appleConfig, revokeApple, type AppleGrant } from "./apple";

/**
 * Deletes an account and everything in it, for good. The website and
 * /api/v1/account both call this. The caller has checked, with
 * supabase.auth.getUser(), that this is the person's own account and that they
 * just signed in. Every step is safe to repeat. Returns null when it worked.
 */
export async function deleteAccount(user: User, apple: { client: "app" | "web"; grant: AppleGrant | null }): Promise<Failure | null> {
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[account] SUPABASE_SECRET_KEY is missing, so accounts can't be deleted.");
    return fail("not_set_up", "Deleting accounts isn't set up on this server yet.");
  }

  // Apple being down must not keep someone from leaving, so this only logs.
  if (user.identities?.some((identity) => identity.provider === "apple")) {
    const config = appleConfig(apple.client);
    if (!config || !apple.grant) console.error("[account] Apple login not revoked:", config ? "nothing to revoke with" : "not set up");
    else await revokeApple(config, apple.grant).catch((error: Error) => console.error("[account] Apple login not revoked:", error.message));
  }

  // Photos first: Supabase refuses to delete a user who still owns files.
  const filesError = await removeAccountFiles(admin, user.id).then(() => null, (e: Error) => e);
  if (filesError) {
    console.error("[account] deleting photos failed", filesError.message);
    return fail("failed", "Couldn't delete your account. Please try again.");
  }

  // The user's rows go with it: they all cascade from profiles.
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error && error.status !== 404) {
    console.error("[account] deleting the user failed", error.status, error.message);
    return fail("failed", "Couldn't delete your account. Please try again.");
  }
  return null;
}

/**
 * Deletes every file in the account's folders in `avatars` and `meal-photos`,
 * by the names account_files reads from the database, and returns how many.
 * (Walking the folders with Storage's list broke on keys like "<id>//x.jpg".)
 * Asks again until none are left, so a remove that took only some is never
 * taken for done; throws if a round removes nothing.
 */
export async function removeAccountFiles(admin: SupabaseClient<Database>, userId: string, { batch = 1000 } = {}): Promise<number> {
  let removed = 0;
  for (;;) {
    const { data, error } = await admin.rpc("account_files", { p_user: userId, p_limit: batch });
    if (error) throw new Error(error.message);
    const files = data ?? [];
    if (files.length === 0) return removed;
    let round = 0;
    for (const bucket of new Set(files.map((file) => file.bucket_id))) {
      const names = files.filter((file) => file.bucket_id === bucket).map((file) => file.name);
      const result = await admin.storage.from(bucket).remove(names);
      if (result.error) throw result.error;
      round += result.data.length;
    }
    // Otherwise the next round would ask for the same files forever.
    if (round === 0) throw new Error(`Storage deleted none of ${files.length} files`);
    removed += round;
  }
}
