import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfDay, todayISO } from "@/lib/dates";
import { placeName, sourceTabs } from "@/lib/halls";
import { getFavorites, type MenuPlace } from "@/features/ranking/favorites";
import type { Profile } from "../profile/shared";
import { getRelationships } from "../social/queries";

type PersonBasics = Pick<Profile, "id" | "username" | "display_name" | "avatar_url">;

/** One line on the Activity page. `at` is an ISO timestamp. */
export type ActivityItem =
  | {
      kind: "follow";
      key: string;
      at: string;
      person: PersonBasics;
      /** For the Follow back button. */
      iFollow: boolean;
    }
  | {
      /** They tagged you as eating with them, on their post. */
      kind: "tag";
      key: string;
      at: string;
      person: PersonBasics;
      /** Their post you're tagged in. */
      post: PostRef;
    }
  | {
      kind: "save";
      key: string;
      at: string;
      person: PersonBasics;
      /** Which of your meals they saved to Want to Try. */
      post: PostRef;
    }
  | {
      /**
       * comment: on your meal. reply: to your comment. mention: @you in a
       * comment. One line per comment: a reply that also @mentions you, on
       * your own meal, is just a reply.
       */
      kind: "comment" | "reply" | "mention";
      key: string;
      at: string;
      person: PersonBasics;
      /** The meal the comment is on: yours for "comment", anyone's otherwise. */
      post: PostRef;
      /** meal_comments.id: the row links to /post/<post.id>?comment=<commentId>. */
      commentId: number;
      body: string;
    }
  | {
      /** Everyone who liked one of your meals, in one line. */
      kind: "like";
      key: string;
      /** The newest like. */
      at: string;
      /** Who liked it most recently. */
      person: PersonBasics;
      /** Everyone else who liked it, newest first. */
      others: PersonBasics[];
      remaining?: number;
      post: PostRef;
    }
  | FavoriteOnMenuItem;

/** Which of your meals a notification is about, for its link and thumbnail. */
export type PostRef = {
  /** meals.id: the post lives at /post/<id>. */
  id: number;
  hall: { slug: string; name: string } | null;
  meal: string | null;
  /** Path in the meal-photos bucket, or null if it has no photo (or it was removed). */
  photoPath: string | null;
};

/** One of your favorite dishes is on today's menu. Not from a person. */
export type FavoriteOnMenuItem = {
  kind: "favorite";
  key: string;
  at: string;
  dishName: string;
  /** Where it's served today: each hall, with its meals or kitchens. */
  places: MenuPlace[];
};

const PERSON = "id, username, display_name, avatar_url";
const DAYS_BACK = 30;
const MAX_ITEMS = 60;
// Likes are grouped by post, so read more of them than lines we show.
const MAX_LIKES = 300;
// The comment a reply answers. !inner, so replies to deleted comments drop out.
// A self-reference has to be embedded by its column ("parent_id"): naming the
// table or foreign key makes PostgREST look for replies instead of the parent.
const ON_REPLY_TO = "parent:parent_id!inner(user_id)";
// The meal a row is on, for its PostRef. Filter on meal.user_id for "your meals".
const ON_MEAL = "meal:meals!inner(id, user_id, meal, photo_path, photo_deleted_at, plate_title_sources, hall:dining_halls(slug, name))";

type MealRow = {
  id: number;
  meal: string | null;
  photo_path: string | null;
  photo_deleted_at: string | null;
  plate_title_sources: unknown;
  hall: unknown;
};

function toPostRef(value: unknown): PostRef | null {
  const meal = one<MealRow>(value);
  if (!meal) return null;
  const hall = one<{ slug: string; name: string }>(meal.hall);
  return {
    id: meal.id,
    // "Mo's Place, Student Center" at the student center, so "lunch at …" names the stall.
    hall: hall && { slug: hall.slug, name: placeName(hall.slug, sourceTabs(meal.plate_title_sources), hall.name) },
    meal: meal.meal ?? null,
    // A removed photo stays in storage but isn't shown (same as get_posts).
    photoPath: meal.photo_deleted_at ? null : meal.photo_path,
  };
}

// Supabase can return a joined row as an object or a one-item list. Normalize it.
function one<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

/**
 * Everything for the Activity page, newest first, plus the time it was loaded:
 * - people who started following you
 * - people who liked, commented on, or saved (Want to Try) your meals
 * - replies to your comments and comments that @mention you
 * - your favorite dishes that are on today's menu
 * Only things done to you: what people you follow log or rank isn't here
 * (that's the feed). Built from existing tables (follows, meal_likes,
 * meal_comments, comment_mentions, saved_plates, dish_favorites) and today's
 * menus, so no extra "notifications" table is needed.
 */
export async function getActivity(
  supabase: SupabaseClient,
  viewerId: string,
): Promise<{ items: ActivityItem[]; now: number }> {
  // Also returned, so "3h ago" is measured from the same moment.
  const now = Date.now();
  const since = new Date(now - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();

  const [newFollowers, likesOnMine, commentsOnMine, repliesToMine, mentionsOfMe, savesOfMine, favorites] = await Promise.all([
    supabase
      .from("follows")
      .select(`created_at, person:profiles!follows_follower_id_fkey(${PERSON})`)
      .eq("followee_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // Likes other people left on your meals.
    supabase
      .from("meal_likes")
      .select(
        `meal_id, created_at, person:profiles!meal_likes_user_id_fkey(${PERSON}), ${ON_MEAL}`,
      )
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_LIKES),
    // Comments other people left on your meals.
    supabase
      .from("meal_comments")
      .select(
        `id, body, created_at, person:profiles!meal_comments_user_id_fkey(${PERSON}), ${ON_MEAL}`,
      )
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // Replies other people left on your comments, on anyone's meal.
    supabase
      .from("meal_comments")
      .select(
        `id, body, created_at, person:profiles!meal_comments_user_id_fkey(${PERSON}), ${ON_REPLY_TO}, ${ON_MEAL}`,
      )
      .eq("parent.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // Comments that @mention you (add_comment never records a self-mention).
    supabase
      .from("comment_mentions")
      .select(
        `created_at, comment:meal_comments!inner(id, body, created_at, person:profiles!meal_comments_user_id_fkey(${PERSON}), ${ON_MEAL})`,
      )
      .eq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // People who saved one of your meals to their Want to Try.
    supabase
      .from("saved_plates")
      .select(
        `id, created_at, person:profiles!saved_plates_user_id_fkey(${PERSON}), ${ON_MEAL}`,
      )
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // A menu that won't load shouldn't take the rest of the notifications with it.
    favoritesOnTodaysMenu(supabase, viewerId).catch((error) => {
      console.warn("[activity] favorites on the menu", (error as Error).message);
      return [];
    }),
  ]);

  const items: ActivityItem[] = [];

  const followerPeople = (newFollowers.data ?? []).flatMap((row) => {
    const person = one<PersonBasics>(row.person);
    return person ? [{ person, at: row.created_at as string }] : [];
  });
  const { iFollow } = await getRelationships(
    supabase,
    viewerId,
    followerPeople.map((f) => f.person.id),
  );
  for (const { person, at } of followerPeople) {
    items.push({ kind: "follow", key: `follow-${person.id}`, at, person, iFollow: iFollow.has(person.id) });
  }

  // One line per post for likes, however many: "Sam, Alex and 3 others liked
  // your lunch". Rows come newest first, so the first like seen for a post is
  // its newest and sets the line's time.
  const likesByPost = new Map<number, Extract<ActivityItem, { kind: "like" }>>();
  for (const row of (likesOnMine.data ?? []) as Record<string, unknown>[]) {
    const person = one<PersonBasics>(row.person);
    const post = toPostRef(row.meal);
    if (!person || !post) continue;
    const line = likesByPost.get(post.id);
    if (line) line.others.push(person);
    else
      likesByPost.set(post.id, {
        kind: "like",
        key: `like-${post.id}`,
        at: row.created_at as string,
        person,
        others: [],
        post,
      });
  }
  items.push(...likesByPost.values());

  // One line per comment, the most specific kind first: a reply to you beats
  // a mention of you, which beats "commented on your meal".
  const commentLines = new Set<number>();
  const commentSources = [
    ["reply", repliesToMine.data ?? []],
    ["mention", (mentionsOfMe.data ?? []).flatMap((row) => one<Record<string, unknown>>(row.comment) ?? [])],
    ["comment", commentsOnMine.data ?? []],
  ] as const;
  for (const [kind, rows] of commentSources) {
    for (const row of rows as Record<string, unknown>[]) {
      const person = one<PersonBasics>(row.person);
      const post = toPostRef(row.meal);
      const id = row.id as number;
      if (!person || !post || commentLines.has(id)) continue;
      commentLines.add(id);
      items.push({
        kind,
        key: `comment-${id}`,
        at: row.created_at as string,
        person,
        post,
        commentId: id,
        body: row.body as string,
      });
    }
  }

  for (const row of (savesOfMine.data ?? []) as Record<string, unknown>[]) {
    const person = one<PersonBasics>(row.person);
    const post = toPostRef(row.meal);
    if (!person || !post) continue;
    items.push({
      kind: "save",
      key: `save-${row.id}`,
      at: row.created_at as string,
      person,
      post,
    });
  }

  items.push(...favorites);

  return { items: items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_ITEMS), now };
}

/**
 * Your favorite dishes on today's menu at any hall, one item per dish. Each is
 * dated when today started in Baltimore, or when you favorited it if that was
 * later, so it counts as new once a day (and right away for a new favorite).
 */
async function favoritesOnTodaysMenu(supabase: SupabaseClient, viewerId: string): Promise<FavoriteOnMenuItem[]> {
  const today = todayISO();
  const dayStart = startOfDay(today);
  return (await getFavorites(supabase, viewerId))
    .filter((favorite) => favorite.today.length > 0)
    .map((favorite) => ({
      kind: "favorite",
      key: `favorite-${favorite.foodId}-${today}`,
      at: favorite.since > dayStart ? favorite.since : dayStart,
      dishName: favorite.name,
      places: favorite.today,
    }));
}

/**
 * How many Activity items arrived after `since` (ISO), for the badge on the
 * bell. Same sources and filters as getActivity, but counts only (no rows),
 * so it's cheap enough to run on every page. Capped at the same 30 days.
 */
export async function countNewActivity(
  supabase: SupabaseClient,
  viewerId: string,
  since: string | null,
): Promise<number> {
  const floor = new Date(Date.now() - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();
  const after = since && since > floor ? since : floor;
  const count = { count: "exact", head: true } as const;
  const onMyMeals = "meal_id, meal:meals!inner(user_id)";

  // Comment notifications count once each, like the lines on the page (a
  // reply that also mentions you is one), so read their ids, not counts.
  const [commentIds, favorites, ...results] = await Promise.all([
    newCommentIds(supabase, viewerId, after),
    // Never fails: the badge shouldn't break over one menu.
    favoritesOnTodaysMenu(supabase, viewerId).catch(() => []),
    supabase.from("follows").select("followee_id", count).eq("followee_id", viewerId).gt("created_at", after),
    supabase
      .from("meal_likes")
      .select(onMyMeals, count)
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gt("created_at", after),
    supabase
      .from("saved_plates")
      .select(onMyMeals, count)
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gt("created_at", after),
  ]);
  const failed = results.find((result) => result.error);
  if (failed) throw failed.error;
  const newFavorites = favorites.filter((item) => item.at > after).length;
  return results.reduce((total, result) => total + (result.count ?? 0), newFavorites + commentIds.size);
}

/** Ids of comments since `after` that notify you: on your meals, replies to you, @you. */
async function newCommentIds(supabase: SupabaseClient, viewerId: string, after: string): Promise<Set<number>> {
  const [onMine, replies, mentions] = await Promise.all([
    supabase
      .from("meal_comments")
      .select("id, meal:meals!inner(user_id)")
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gt("created_at", after)
      .limit(MAX_ITEMS),
    supabase
      .from("meal_comments")
      .select(`id, ${ON_REPLY_TO}`)
      .eq("parent.user_id", viewerId)
      .neq("user_id", viewerId)
      .gt("created_at", after)
      .limit(MAX_ITEMS),
    supabase.from("comment_mentions").select("comment_id").eq("user_id", viewerId).gt("created_at", after).limit(MAX_ITEMS),
  ]);
  const failed = [onMine, replies, mentions].find((result) => result.error);
  if (failed) throw failed.error;
  return new Set([
    ...(onMine.data ?? []).map((row) => row.id as number),
    ...(replies.data ?? []).map((row) => row.id as number),
    ...(mentions.data ?? []).map((row) => row.comment_id as number),
  ]);
}

/**
 * When you last opened your notifications (ISO), or null if you never have.
 * Stored in activity_seen, so it's the same on every device. `legacyCookie`
 * is the old per-browser cookie, used only until the first visit that writes
 * the table, so nobody's notifications all turn "new" at once.
 */
export async function getActivitySeenAt(
  supabase: SupabaseClient,
  viewerId: string,
  legacyCookie: string | null,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("activity_seen")
    .select("seen_at")
    .eq("user_id", viewerId)
    .maybeSingle();
  if (error) console.warn("[activity] seen_at", error.message);
  const seenAt = (data?.seen_at as string | undefined) ?? legacyCookie;
  // Same format as the timestamps it's compared with in the browser.
  return seenAt ? new Date(seenAt).toISOString() : null;
}

/**
 * Record that you just opened your notifications. Returns when you'd last
 * opened them before this (ISO, or null), so this visit can still highlight
 * what's new.
 */
export async function markActivitySeenNow(
  supabase: SupabaseClient,
  legacyCookie: string | null,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("mark_activity_seen");
  if (error) console.warn("[activity] mark seen", error.message);
  const previous = (data as string | null) ?? legacyCookie;
  return previous ? new Date(previous).toISOString() : null;
}
