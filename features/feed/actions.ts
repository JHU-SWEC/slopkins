"use server";

// Feed post actions: likes, comments, saving plates, and soft deletes for your
// own posts. The writes themselves are shared with the iPhone app
// (packages/core/src/feed/writes.ts); these check who's signed in and refresh the page.
import { refresh } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as writes from "@slopkins/core/feed/writes";
import type { FeedComment } from "@slopkins/core/feed/queries";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export type ActionResult = writes.PostResult;

/** Runs a write as whoever is signed in, then refreshes if it changed anything. */
async function asUser<Result extends ActionResult>(
  loggedOut: string,
  write: (caller: { supabase: SupabaseClient; userId: string }) => Promise<Result>,
): Promise<Result | ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: loggedOut };
  const result = await write({ supabase, userId: user.id });
  // An edit can fail halfway with part of it saved: show that part.
  if (!result.error || result.patch) refresh();
  return result;
}

/** Posts some text and maybe a photo, without logging a meal. */
export async function createTextPostAction(body: string, photoPath: string | null): Promise<ActionResult> {
  return asUser("Log in to post.", (caller) => writes.createTextPost(caller, body, photoPath));
}

/** Hides the whole post. Rankings made from it stay on your list. */
export async function deletePostAction(mealId: number): Promise<ActionResult> {
  return asUser("Log in first.", (caller) => writes.deletePost(caller, mealId));
}

/** Saves the Edit post popup. Only what changed is sent. */
export async function editPostAction(mealId: number, changes: writes.PostChanges): Promise<ActionResult> {
  return asUser("Log in first.", (caller) => writes.editPost(caller, mealId, changes));
}

/** Like (liked = true) or unlike a post. You can like your own. */
export async function setLiked(mealId: number, liked: boolean): Promise<ActionResult> {
  return asUser("Log in to like posts.", (caller) => writes.setPostLiked(caller, mealId, liked));
}

/** Like (liked = true) or unlike a comment under a post. */
export async function setCommentLiked(commentId: number, liked: boolean): Promise<ActionResult> {
  return asUser("Log in to like comments.", (caller) => writes.setCommentLiked(caller, commentId, liked));
}

/** Adds a comment to a post, or a reply when `parentId` is a comment on it. */
export async function addComment(
  mealId: number, body: string, parentId?: number | null,
): Promise<ActionResult & { comment?: FeedComment }> {
  return asUser("Log in to comment.", (caller) => writes.addComment(caller, mealId, body, parentId));
}

/** Hides a comment. Works for its author and for the post's owner. */
export async function deleteComment(commentId: number): Promise<ActionResult> {
  return asUser("Log in first.", (caller) => writes.deleteComment(caller, commentId));
}

/** Saves someone else's plate to your Want to Try list as one entry, or removes it (save = false). */
export async function setPlateSaved(mealId: number, save: boolean): Promise<ActionResult> {
  return asUser("Log in to save plates.", (caller) => writes.setPlateSaved(caller, mealId, save));
}

/** Removes a saved plate by its own id (works even if the original post is gone). */
export async function removeSavedPlate(plateId: number): Promise<ActionResult & { total?: number }> {
  return asUser("Log in to change your list.", (caller) => writes.removeSavedPlate(caller, plateId));
}
