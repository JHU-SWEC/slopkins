import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { avatarSrc, shownName } from "@/features/auth-social/profile/shared";
import { topPicks } from "@/features/dining/serving-now";
import { CLOSED, hallStatus } from "@/features/dining/hall-status";
import { todayISO } from "@/lib/dates";
import { halls, type HallSlug } from "@/lib/halls";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export type Friend = { id: string; name: string; avatar: string | null };

export type HallSummary = {
  slug: HallSlug;
  name: string;
  /** Serving something right now (or, for halls without meals, has a menu today). */
  open: boolean;
  /** "Serving dinner", "Dinner at 5 pm", "Closed", "Opens at 11 am", "4 kitchens", … */
  status: string;
  /** The top-rated main being served now (or next), liked band on MIN_PICK_PLATES+ plates only (serving-now.ts); null when none or the hall is closed for the day. */
  score: number | null;
  /** That main's name, shown beside its score so the number explains itself. */
  topDish: string | null;
  /** The best score among open halls. */
  isBest: boolean;
  /** People you follow who logged a meal here today, most recent first. */
  friends: Friend[];
};

/**
 * Every hall at a glance, for the Menus map and the overview list: whether
 * it's serving, its best dish's score, and which of your friends ate there
 * today. Deduplicated per request (the map and the list on /dining both ask).
 * Calls connection(): render in Suspense.
 */
export const getHallSummaries = cache(async (): Promise<HallSummary[]> => {
  await connection();
  const [statuses, tops, friends] = await Promise.all([
    Promise.all(halls.map(hallStatus)),
    Promise.all(halls.map((hall) => topPicks(hall, 1).catch(() => null))),
    getFriendsByHall().catch(() => new Map<string, Friend[]>()),
  ]);
  const summaries = halls.map((hall, i) => {
    // Done for the day: today's best dish isn't something you can go get. Halls
    // opening later still show it ("Opens at 11 am · …"), as a preview.
    const pick = statuses[i].status === CLOSED ? undefined : tops[i]?.picks[0];
    return {
      slug: hall.slug,
      name: hall.name,
      ...statuses[i],
      score: pick?.score ?? null,
      topDish: pick?.name ?? null,
      isBest: false,
      friends: friends.get(hall.slug) ?? [],
    };
  });
  const best = summaries
    .filter((s) => s.open && s.score !== null)
    .sort((a, b) => b.score! - a.score!)[0];
  if (best) best.isBest = true;
  return summaries;
});

/**
 * Halls by slug, each with the people you follow who logged a meal there today.
 * Deduplicated per request. Calls connection(): render in Suspense.
 */
export const getFriendsByHall = cache(async (): Promise<Map<string, Friend[]>> => {
  await connection();
  const supabase = await createClient();
  const user = await getSignedInUser(supabase).then(({ data }) => data.user);
  if (!user) return new Map();

  const { data: follows } = await supabase.from("follows").select("followee_id").eq("follower_id", user.id);
  const ids = (follows ?? []).map((f) => f.followee_id);
  if (ids.length === 0) return new Map();

  const { data } = await supabase
    .from("meals")
    .select("user_id, created_at, dining_halls(slug), profiles(username, display_name, avatar_url)")
    .eq("eaten_on", todayISO())
    .in("user_id", ids)
    .order("created_at", { ascending: false });
  // Both embeds are to-one (meals' foreign keys); the untyped client reads them as arrays.
  const meals = (data ?? []) as unknown as {
    user_id: string;
    dining_halls: { slug: string } | null;
    profiles: { username: string; display_name: string | null; avatar_url: string | null } | null;
  }[];

  const byHall = new Map<string, Friend[]>();
  for (const meal of meals) {
    const slug = meal.dining_halls?.slug;
    const profile = meal.profiles;
    if (!slug || !profile) continue;
    const list = byHall.get(slug) ?? [];
    if (list.some((f) => f.id === meal.user_id)) continue;
    list.push({ id: meal.user_id, name: shownName(profile), avatar: avatarSrc(profile.avatar_url) });
    byHall.set(slug, list);
  }
  return byHall;
});

/** "Maya ate here today", "Maya and 2 more friends ate here today". */
export function friendsLine(friends: Friend[]) {
  if (friends.length === 0) return "";
  const first = friends[0].name;
  if (friends.length === 1) return `${first} ate here today`;
  const more = friends.length - 1;
  return `${first} and ${more} more friend${more === 1 ? "" : "s"} ate here today`;
}
