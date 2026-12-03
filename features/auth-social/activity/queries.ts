import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfDay, todayISO } from "@/lib/dates";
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
      kind: "save";
      key: string;
      at: string;
      person: PersonBasics;
      /** Which of your meals they saved to Want to Try. */
      hall: { slug: string; name: string } | null;
      meal: string | null;
    }
  | {
      kind: "comment";
      key: string;
      at: string;
      person: PersonBasics;
      /** Which of your meals they commented on. */
      hall: { slug: string; name: string } | null;
      meal: string | null;
      body: string;
    }
  | {
      kind: "like";
      key: string;
      at: string;
      person: PersonBasics;
      /** Which of your meals they liked. */
      hall: { slug: string; name: string } | null;
      meal: string | null;
    }
  | FavoriteOnMenuItem;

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

// Supabase can return a joined row as an object or a one-item list. Normalize it.
function one<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

/**
 * Everything for the Activity page, newest first, plus the time it was loaded:
 * - people who started following you
 * - people who liked, commented on, or saved (Want to Try) your meals
 * - your favorite dishes that are on today's menu
 * Only things done to you: what people you follow log or rank isn't here
 * (that's the feed). Built from existing tables (follows, meal_likes,
 * meal_comments, saved_plates, dish_favorites) and today's menus, so no
 * extra "notifications" table is needed.
 */
export async function getActivity(
  supabase: SupabaseClient,
  viewerId: string,
): Promise<{ items: ActivityItem[]; now: number }> {
  // Also returned, so "3h ago" is measured from the same moment.
  const now = Date.now();
  const since = new Date(now - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();

  const [newFollowers, likesOnMine, commentsOnMine, savesOfMine, favorites] = await Promise.all([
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
        `meal_id, created_at, person:profiles!meal_likes_user_id_fkey(${PERSON}), meal:meals!inner(user_id, meal, hall:dining_halls(slug, name))`,
      )
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // Comments other people left on your meals.
    supabase
      .from("meal_comments")
      .select(
        `id, body, created_at, person:profiles!meal_comments_user_id_fkey(${PERSON}), meal:meals!inner(user_id, meal, hall:dining_halls(slug, name))`,
      )
      .eq("meal.user_id", viewerId)
      .neq("user_id", viewerId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ITEMS),
    // People who saved one of your meals to their Want to Try.
    supabase
      .from("saved_plates")
      .select(
        `id, created_at, person:profiles!saved_plates_user_id_fkey(${PERSON}), meal:meals!inner(user_id, meal, hall:dining_halls(slug, name))`,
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

  for (const row of (likesOnMine.data ?? []) as Record<string, unknown>[]) {
    const person = one<PersonBasics>(row.person);
    const meal = one<{ meal: string | null; hall: unknown }>(row.meal);
    if (!person || !meal) continue;
    items.push({
      kind: "like",
      key: `like-${person.id}-${row.meal_id}`,
      at: row.created_at as string,
      person,
      hall: one<{ slug: string; name: string }>(meal.hall),
      meal: meal.meal ?? null,
    });
  }

  for (const row of (commentsOnMine.data ?? []) as Record<string, unknown>[]) {
    const person = one<PersonBasics>(row.person);
    const meal = one<{ meal: string | null; hall: unknown }>(row.meal);
    if (!person || !meal) continue;
    items.push({
      kind: "comment",
      key: `comment-${row.id}`,
      at: row.created_at as string,
      person,
      hall: one<{ slug: string; name: string }>(meal.hall),
      meal: meal.meal ?? null,
      body: row.body as string,
    });
  }

  for (const row of (savesOfMine.data ?? []) as Record<string, unknown>[]) {
    const person = one<PersonBasics>(row.person);
    const meal = one<{ meal: string | null; hall: unknown }>(row.meal);
    if (!person || !meal) continue;
    items.push({
      kind: "save",
      key: `save-${row.id}`,
      at: row.created_at as string,
      person,
      hall: one<{ slug: string; name: string }>(meal.hall),
      meal: meal.meal ?? null,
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

  const [favorites, ...results] = await Promise.all([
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
      .from("meal_comments")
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
  return results.reduce((total, result) => total + (result.count ?? 0), newFavorites);
}
