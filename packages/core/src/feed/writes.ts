// Everything a signed-in person can change about posts and comments. The
// website's Server Actions and the app both call these, so the rules and
// messages match. RLS and the database functions decide who may do what.
// Soft deletes remove nothing: they set a timestamp and the post, photo or
// comment is hidden.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "../page-cursor";
import { MEAL_PHOTO_PATH } from "../ranking/photo";
import { blockedTextMessage, isBlockedText } from "../safety/text-filter";
import type { FeedComment, FeedPost } from "./queries";

/** Who's asking, with a client that acts as them. */
type Caller = { supabase: SupabaseClient; userId: string };

export type PostPatch = Partial<Pick<FeedPost, "caption" | "photoPath" | "tagged" | "likedByMe" | "likes" | "savedByMe" | "saves">>;
export type PostResult = { error?: string; patch?: PostPatch; deleted?: true };

export type PostChanges = { notes?: string; removePhoto?: boolean; tagged?: string[] };

/** Same limit as the database column (meals.caption). */
export const MAX_NOTES = 500;
/** Same cap as log_meal and set_meal_tags. */
export const MAX_TAGS = 10;
// The order posts_page lists tagged people in.
const byName = (person: { display_name: string | null; username: string }) => person.display_name?.trim() || person.username;

function isId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/** The database refuses to leave a text post with neither text nor a photo (meals_kind_shape). */
const isEmptyPost = (error: { code?: string } | null) => error?.code === "23514";
const EMPTY_POST = "A post needs some text or a photo.";

/** Posts some text, and maybe a photo already in the meal-photos bucket, without logging a meal. */
export async function createTextPost({ supabase, userId }: Caller, body: string, photoPath: string | null): Promise<PostResult> {
  if (typeof body !== "string" || body.length > MAX_NOTES) return { error: `Posts must be ${MAX_NOTES} characters or fewer.` };
  if (photoPath !== null && (typeof photoPath !== "string" || !MEAL_PHOTO_PATH.test(photoPath) || !photoPath.startsWith(`${userId}/`))) {
    return { error: "That photo couldn't be used. Try adding it again." };
  }
  if (!body.trim() && !photoPath) return { error: EMPTY_POST };
  const { error } = await supabase.rpc("create_text_post", { p_body: body, p_photo_path: photoPath ?? undefined });
  if (isBlockedText(error)) return { error: blockedTextMessage("Your post") };
  if (error?.code === "SK003") return { error: "That's the most you can post in a day. Try again tomorrow." };
  if (error) {
    console.error("[feed] create_text_post failed", error);
    return { error: "Couldn't post that. Please try again." };
  }
  return {};
}

/** Hides the whole post. Rankings made from it stay on your list. */
export async function deletePost({ supabase }: Caller, mealId: number): Promise<PostResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };
  const { error } = await supabase.rpc("soft_delete_meal", { p_meal_id: mealId });
  if (error) {
    console.error("[feed] soft_delete_meal failed", error);
    return { error: "Couldn't delete this post. Please try again." };
  }
  return { deleted: true };
}

/**
 * Saves the Edit post popup: new notes (blank removes them) and, if asked,
 * hides the photo. Only what changed is sent.
 */
export async function editPost({ supabase }: Caller, mealId: number, changes: PostChanges): Promise<PostResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };
  const { notes, removePhoto, tagged } = changes ?? {};
  if (notes !== undefined && (typeof notes !== "string" || notes.length > MAX_NOTES)) {
    return { error: `Notes must be ${MAX_NOTES} characters or fewer.` };
  }
  if (
    tagged !== undefined &&
    (!Array.isArray(tagged) || tagged.length > MAX_TAGS || !tagged.every((id) => typeof id === "string" && isUuid(id)))
  ) {
    return { error: `You can tag up to ${MAX_TAGS} people.` };
  }

  const patch: PostPatch = {};
  if (notes !== undefined) {
    const { error } = await supabase.rpc("set_meal_caption", { p_meal_id: mealId, p_caption: notes });
    if (isBlockedText(error)) return { error: blockedTextMessage("What you wrote") };
    if (isEmptyPost(error)) return { error: EMPTY_POST };
    if (error) {
      console.error("[feed] set_meal_caption failed", error);
      return { error: "Couldn't save your notes. Please try again." };
    }
    // Match set_meal_caption's SQL btrim behavior.
    patch.caption = notes.replace(/^ +| +$/g, "") || null;
  }
  if (tagged !== undefined) {
    const ids = [...new Set(tagged)];
    const { error } = await supabase.rpc("set_meal_tags", { p_meal_id: mealId, p_user_ids: ids });
    if (error) {
      console.error("[feed] set_meal_tags failed", error);
      return { error: "Couldn't save who you tagged. Please try again.", patch };
    }
    const { data } = await supabase
      .from("meal_tags")
      .select("person:profiles!meal_tags_user_id_fkey(id, username, display_name, avatar_url)")
      .eq("meal_id", mealId);
    patch.tagged = (data ?? [])
      .flatMap((row) => (Array.isArray(row.person) ? row.person : row.person ? [row.person] : []))
      .sort((a, b) => byName(a).localeCompare(byName(b)));
  }
  if (removePhoto === true) {
    const { error } = await supabase.rpc("remove_meal_photo", { p_meal_id: mealId });
    if (isEmptyPost(error)) return { error: EMPTY_POST, patch };
    if (error) {
      console.error("[feed] remove_meal_photo failed", error);
      return { error: "Couldn't remove the photo. Please try again.", patch };
    }
    patch.photoPath = null;
  }
  return { patch };
}

/** Like (liked = true) or unlike a post. You can like your own. */
export async function setPostLiked({ supabase, userId }: Caller, mealId: number, liked: boolean): Promise<PostResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };

  const { error } = liked
    ? await supabase.from("meal_likes").insert({ user_id: userId, meal_id: mealId })
    : await supabase.from("meal_likes").delete().eq("user_id", userId).eq("meal_id", mealId);

  // 23505 = "already exists": you already liked it, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[feed] like failed", error);
    return { error: liked ? "Couldn't like this post." : "Couldn't unlike this post." };
  }
  const { count } = await supabase.from("meal_likes").select("meal_id", { count: "exact", head: true }).eq("meal_id", mealId);
  return { patch: { likedByMe: liked, ...(count === null ? {} : { likes: count }) } };
}

/** Like (liked = true) or unlike a comment under a post. */
export async function setCommentLiked({ supabase, userId }: Caller, commentId: number, liked: boolean): Promise<PostResult> {
  if (!isId(commentId)) return { error: "That comment couldn't be found." };

  const { error } = liked
    ? await supabase.from("comment_likes").insert({ user_id: userId, comment_id: commentId })
    : await supabase.from("comment_likes").delete().eq("user_id", userId).eq("comment_id", commentId);

  // 23505 = "already exists": you already liked it, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[feed] comment like failed", error);
    return { error: liked ? "Couldn't like that comment." : "Couldn't unlike that comment." };
  }
  return {};
}

export const MAX_COMMENT = 500;

/**
 * Adds a comment to a post, or a reply when `parentId` is a comment on it.
 * @mentions of real usernames are saved (and notify them) by add_comment.
 */
export async function addComment(
  { supabase }: Caller, mealId: number, body: string, parentId?: number | null,
): Promise<PostResult & { comment?: FeedComment }> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { error: "Write something first." };
  if (text.length > MAX_COMMENT) return { error: `Comments can be up to ${MAX_COMMENT} characters.` };
  if (parentId != null && !isId(parentId)) return { error: "That comment couldn't be found." };

  const { data: commentId, error } = await supabase.rpc("add_comment", {
    p_meal_id: mealId,
    p_body: text,
    ...(parentId ? { p_parent_id: parentId } : {}),
  });
  if (isBlockedText(error)) return { error: blockedTextMessage("Your comment") };
  if (error) {
    console.error("[feed] add_comment failed", error);
    // Raised by add_comment when the comment you're replying to was just deleted.
    if (error.message.includes("Comment not found")) return { error: "That comment was deleted." };
    return { error: "Couldn't post your comment. Please try again." };
  }
  const { data } = await supabase.rpc("get_comment_focus", { p_meal: mealId, p_comment: commentId });
  const focus = data as { root: FeedComment; reply: FeedComment | null } | null;
  const comment = focus?.reply ?? focus?.root;
  return comment ? { comment } : {};
}

/** Hides a comment. Works for its author and for the post's owner. */
export async function deleteComment({ supabase }: Caller, commentId: number): Promise<PostResult> {
  if (!isId(commentId)) return { error: "That comment couldn't be found." };
  const { error } = await supabase.rpc("soft_delete_comment", { p_comment_id: commentId });
  if (error) {
    console.error("[feed] soft_delete_comment failed", error);
    return { error: "Couldn't delete this comment." };
  }
  return {};
}

/**
 * Saves someone else's plate (the whole combination of dishes) to your Want to
 * Try list as one entry, or removes it (save = false).
 */
export async function setPlateSaved({ supabase, userId }: Caller, mealId: number, save: boolean): Promise<PostResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };

  if (!save) {
    const { error } = await supabase.from("saved_plates").delete().eq("user_id", userId).eq("meal_id", mealId);
    if (error) return { error: "Couldn't remove that. Please try again." };
    return savedPatch(supabase, mealId, save);
  }

  const { data: meal } = await supabase
    .from("meals")
    .select("user_id, dining_hall_id, meal, meal_dishes(dish_id)")
    .eq("id", mealId)
    .maybeSingle();
  if (!meal) return { error: "That post couldn't be found." };
  if (meal.user_id === userId) return { error: "This is your own plate." };
  const dishIds = (meal.meal_dishes ?? []).map((row) => row.dish_id);
  if (dishIds.length === 0) return { error: "This plate has no dishes to save." };

  const { error } = await supabase.from("saved_plates").insert({
    user_id: userId,
    meal_id: mealId,
    dining_hall_id: meal.dining_hall_id,
    meal: meal.meal,
    dish_ids: dishIds,
  });
  // 23505 = already saved, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[feed] saving plate failed", error);
    return { error: "Couldn't save that. Please try again." };
  }
  return savedPatch(supabase, mealId, save);
}

async function savedPatch(supabase: SupabaseClient, mealId: number, savedByMe: boolean): Promise<PostResult> {
  const { data } = await supabase.rpc("meal_save_counts", { p_meal_ids: [mealId] });
  return { patch: { savedByMe, ...(data ? { saves: data[0]?.saves ?? 0 } : {}) } };
}

/** Removes a saved plate by its own id (works even if the original post is gone). */
export async function removeSavedPlate({ supabase, userId }: Caller, plateId: number): Promise<PostResult & { total?: number }> {
  if (!isId(plateId)) return { error: "Couldn't remove that." };
  const { error } = await supabase.from("saved_plates").delete().eq("user_id", userId).eq("id", plateId);
  if (error) return { error: "Couldn't remove that. Please try again." };
  const { count } = await supabase.from("saved_plates").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return count === null ? {} : { total: count };
}
