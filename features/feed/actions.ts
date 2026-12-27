"use server";

// Feed post actions: likes, comments, saving plates, and soft deletes for your
// own posts. Soft deletes remove nothing: the database functions set a
// timestamp and the app hides the post, photo, or comment.
import { refresh } from "next/cache";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { MEAL_PHOTO_PATH } from "@/features/ranking/photo";
import type { FeedComment, FeedPost } from "./queries";
import { BLOCKED_TEXT_MESSAGE, isBlockedText } from "@/lib/text-filter";

export type PostPatch = Partial<Pick<FeedPost, "caption" | "photoPath" | "tagged" | "likedByMe" | "likes" | "savedByMe" | "saves">>;
export type ActionResult = { error?: string; patch?: PostPatch; deleted?: true };

/** Same limit as the database column (meals.caption). */
const MAX_NOTES = 500;
/** Same cap as set_meal_tags. */
const MAX_TAGS = 10;
// The order posts_page lists tagged people in.
const byName = (person: { display_name: string | null; username: string }) => person.display_name?.trim() || person.username;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/**
 * Posts to the feed without logging a meal: some text (up to 500 characters)
 * and an optional photo, already uploaded to the meal-photos bucket by the
 * browser. Followers see it on their feed like a meal post.
 */
export async function createTextPostAction(body: string, photoPath: string | null): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to post." };
  if (typeof body !== "string" || body.length > MAX_NOTES) {
    return { error: `Posts must be ${MAX_NOTES} characters or fewer.` };
  }
  if (photoPath !== null && (typeof photoPath !== "string" || !MEAL_PHOTO_PATH.test(photoPath) || !photoPath.startsWith(`${user.id}/`))) {
    return { error: "That photo couldn't be used. Try adding it again." };
  }
  if (!body.trim() && !photoPath) return { error: "Write something or add a photo." };

  const { error } = await supabase.rpc("create_text_post", { p_body: body, p_photo_path: photoPath });
  if (error) {
    console.error("[feed] create_text_post failed", error);
    if (isBlockedText(error)) return { error: BLOCKED_TEXT_MESSAGE };
    return { error: "Couldn't post that. Please try again." };
  }
  refresh();
  return {};
}

/** Hides the whole post. Rankings made from it stay on your list. */
export async function deletePostAction(mealId: number): Promise<ActionResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("soft_delete_meal", { p_meal_id: mealId });
  if (error) {
    console.error("[feed] soft_delete_meal failed", error);
    return { error: "Couldn't delete this post. Please try again." };
  }
  refresh();
  return { deleted: true };
}

/**
 * Saves the Edit post popup: new notes (blank removes them) and, if asked,
 * hides the photo. Only what changed is sent.
 */
export async function editPostAction(
  mealId: number,
  changes: { notes?: string; removePhoto?: boolean; tagged?: string[] },
): Promise<ActionResult> {
  if (!isId(mealId)) return { error: "That post couldn't be found." };
  const { notes, removePhoto, tagged } = changes ?? {};
  if (notes !== undefined && (typeof notes !== "string" || notes.length > MAX_NOTES)) {
    return { error: `Notes must be ${MAX_NOTES} characters or fewer.` };
  }
  if (
    tagged !== undefined &&
    (!Array.isArray(tagged) || tagged.length > MAX_TAGS || !tagged.every((id) => typeof id === "string" && UUID.test(id)))
  ) {
    return { error: `You can tag up to ${MAX_TAGS} people.` };
  }

  const supabase = await createClient();
  const patch: PostPatch = {};
  if (notes !== undefined) {
    const { error } = await supabase.rpc("set_meal_caption", { p_meal_id: mealId, p_caption: notes });
    if (error) {
      console.error("[feed] set_meal_caption failed", error);
      if (isBlockedText(error)) return { error: BLOCKED_TEXT_MESSAGE };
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
      refresh(); // the notes may have saved; show them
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
    if (error) {
      console.error("[feed] remove_meal_photo failed", error);
      refresh(); // the notes may have saved; show them
      return { error: "Couldn't remove the photo. Please try again.", patch };
    }
    patch.photoPath = null;
  }
  refresh();
  return { patch };
}

/** Like (liked = true) or unlike a post. You can like your own. */
export async function setLiked(mealId: number, liked: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to like posts." };
  if (!isId(mealId)) return { error: "That post couldn't be found." };

  const { error } = liked
    ? await supabase.from("meal_likes").insert({ user_id: user.id, meal_id: mealId })
    : await supabase.from("meal_likes").delete().eq("user_id", user.id).eq("meal_id", mealId);

  // 23505 = "already exists": you already liked it, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[feed] like failed", error);
    return { error: liked ? "Couldn't like this post." : "Couldn't unlike this post." };
  }
  const { count } = await supabase.from("meal_likes").select("meal_id", { count: "exact", head: true }).eq("meal_id", mealId);
  refresh();
  return { patch: { likedByMe: liked, ...(count === null ? {} : { likes: count }) } };
}

/** Like (liked = true) or unlike a comment under a post. */
export async function setCommentLiked(commentId: number, liked: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to like comments." };
  if (!isId(commentId)) return { error: "That comment couldn't be found." };

  const { error } = liked
    ? await supabase.from("comment_likes").insert({ user_id: user.id, comment_id: commentId })
    : await supabase.from("comment_likes").delete().eq("user_id", user.id).eq("comment_id", commentId);

  // 23505 = "already exists": you already liked it, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[feed] comment like failed", error);
    return { error: liked ? "Couldn't like that comment." : "Couldn't unlike that comment." };
  }
  refresh();
  return {};
}

const MAX_COMMENT = 500;

/**
 * Adds a comment to a post, or a reply when `parentId` is a comment on it.
 * @mentions of real usernames are saved (and notify them) by add_comment.
 */
export async function addComment(mealId: number, body: string, parentId?: number | null): Promise<ActionResult & { comment?: FeedComment }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to comment." };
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
  if (error) {
    console.error("[feed] add_comment failed", error);
    // Raised by add_comment when the comment you're replying to was just deleted.
    if (error.message.includes("Comment not found")) return { error: "That comment was deleted." };
    if (isBlockedText(error)) return { error: BLOCKED_TEXT_MESSAGE };
    return { error: "Couldn't post your comment. Please try again." };
  }
  const { data } = await supabase.rpc("get_comment_focus", { p_meal: mealId, p_comment: commentId });
  const focus = data as { root: FeedComment; reply: FeedComment | null } | null;
  refresh();
  const comment = focus?.reply ?? focus?.root;
  return comment ? { comment } : {};
}

/** Hides a comment. Works for its author and for the post's owner. */
export async function deleteComment(commentId: number): Promise<ActionResult> {
  if (!isId(commentId)) return { error: "That comment couldn't be found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("soft_delete_comment", { p_comment_id: commentId });
  if (error) {
    console.error("[feed] soft_delete_comment failed", error);
    return { error: "Couldn't delete this comment." };
  }
  refresh();
  return {};
}

/**
 * Saves someone else's plate (the whole combination of dishes) to your Want to
 * Try list as one entry, or removes it (save = false).
 */
export async function setPlateSaved(mealId: number, save: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to save plates." };
  if (!isId(mealId)) return { error: "That post couldn't be found." };

  if (!save) {
    const { error } = await supabase.from("saved_plates").delete().eq("user_id", user.id).eq("meal_id", mealId);
    if (error) return { error: "Couldn't remove that. Please try again." };
    return savedPatch(supabase, mealId, save);
  }

  const { data: meal } = await supabase
    .from("meals")
    .select("user_id, dining_hall_id, meal, meal_dishes(dish_id)")
    .eq("id", mealId)
    .maybeSingle();
  if (!meal) return { error: "That post couldn't be found." };
  if (meal.user_id === user.id) return { error: "This is your own plate." };
  const dishIds = (meal.meal_dishes ?? []).map((row) => row.dish_id);
  if (dishIds.length === 0) return { error: "This plate has no dishes to save." };

  const { error } = await supabase.from("saved_plates").insert({
    user_id: user.id,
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

async function savedPatch(supabase: Awaited<ReturnType<typeof createClient>>, mealId: number, savedByMe: boolean): Promise<ActionResult> {
  const { data } = await supabase.rpc("meal_save_counts", { p_meal_ids: [mealId] });
  refresh();
  return { patch: { savedByMe, ...(data ? { saves: data[0]?.saves ?? 0 } : {}) } };
}

/** Removes a saved plate by its own id (works even if the original post is gone). */
export async function removeSavedPlate(plateId: number): Promise<ActionResult & { total?: number }> {
  if (!isId(plateId)) return { error: "Couldn't remove that." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to change your list." };
  const { error } = await supabase.from("saved_plates").delete().eq("user_id", user.id).eq("id", plateId);
  if (error) return { error: "Couldn't remove that. Please try again." };
  const { count } = await supabase.from("saved_plates").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  refresh();
  return count === null ? {} : { total: count };
}
