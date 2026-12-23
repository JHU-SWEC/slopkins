// Following and blocking, shared by the website's Server Actions and the app.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "../page-cursor";

/** Who's asking, with a client that acts as them. */
type Caller = { supabase: SupabaseClient; userId: string };
export type SocialResult = { error?: string };

const NOT_FOUND = "That account couldn't be found.";

/** Follow (follow = true) or unfollow (follow = false) another user. */
export async function setFollowing({ supabase, userId }: Caller, targetId: string, follow: boolean): Promise<SocialResult> {
  if (!isUuid(targetId)) return { error: NOT_FOUND };
  if (targetId === userId) return { error: "You can't follow yourself." };
  // follows rows mean "follower_id follows followee_id". The database only lets
  // you add or remove rows where you are the follower.
  const { error } = follow
    ? await supabase.from("follows").insert({ follower_id: userId, followee_id: targetId })
    : await supabase.from("follows").delete().eq("follower_id", userId).eq("followee_id", targetId);
  // 23505 = "already exists": you already follow them, which is what we wanted.
  if (error && error.code !== "23505") {
    return { error: follow ? "Couldn't follow. Please try again." : "Couldn't unfollow. Please try again." };
  }
  return {};
}

export const BLOCK_EXPLAINED =
  "You'll unfollow each other and stop seeing each other's posts and comments. They can't follow you, comment on your posts, or see your profile. They won't be told.";

export async function setBlocked({ supabase, userId }: Caller, targetId: string, block: boolean): Promise<SocialResult> {
  if (!isUuid(targetId)) return { error: NOT_FOUND };
  if (targetId === userId) return { error: "You can't block yourself." };
  const { error } = await supabase.rpc(block ? "block_user" : "unblock_user", { p_user: targetId });
  return error ? { error: `Couldn't ${block ? "block" : "unblock"}. Please try again.` } : {};
}
