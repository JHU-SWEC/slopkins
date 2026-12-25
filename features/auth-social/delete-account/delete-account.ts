import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { fail, type Failure } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { appleConfig, revokeApple, type AppleGrant } from "./apple";

/** Every bucket with a folder per user. */
const BUCKETS = ["avatars", "meal-photos"];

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
  for (const bucket of BUCKETS) {
    const error = await emptyFolder(admin, bucket, user.id).catch((e: Error) => e);
    if (error) {
      console.error("[account] deleting photos failed", bucket, error.message);
      return fail("failed", "Couldn't delete your account. Please try again.");
    }
  }

  // The user's rows go with it: they all cascade from profiles.
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error && error.status !== 404) {
    console.error("[account] deleting the user failed", error.status, error.message);
    return fail("failed", "Couldn't delete your account. Please try again.");
  }
  return null;
}

/** Deletes every file in a folder and the folders inside it. */
async function emptyFolder(admin: SupabaseClient, bucket: string, folder: string): Promise<void> {
  const storage = admin.storage.from(bucket);
  for (;;) {
    const { data, error } = await storage.list(folder, { limit: 500 });
    if (error) throw error;
    if (data.length === 0) return;
    // Folders come back without an id.
    for (const item of data.filter((entry) => entry.id === null)) await emptyFolder(admin, bucket, `${folder}/${item.name}`);
    const files = data.filter((entry) => entry.id !== null).map((entry) => `${folder}/${entry.name}`);
    if (files.length) {
      const removed = await storage.remove(files);
      if (removed.error) throw removed.error;
      if (removed.data.length === 0) throw new Error("Storage deleted nothing");
    }
  }
}
