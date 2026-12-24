import "server-only";
import { getFriendsByHall as readFriendsByHall } from "@slopkins/core/dining/friends";
import { cache } from "react";
import { connection } from "next/server";
import { avatarSrc } from "@/features/auth-social/profile/shared";
import { shownName } from "@slopkins/core/profile/shared";
import { topPicks } from "@/features/dining/serving-now";
import { CLOSED, hallStatus } from "@/features/dining/hall-status";
import { halls, type HallSlug } from "@slopkins/core/halls";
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

/** getFriendsByHall for whoever is signed in. Deduplicated per request. Calls connection(): render in Suspense. */
export const getFriendsByHall = cache(async (): Promise<Map<string, Friend[]>> => {
  await connection();
  const supabase = await createClient();
  const user = await getSignedInUser(supabase).then(({ data }) => data.user);
  if (!user) return new Map();
  const byHall = await readFriendsByHall(supabase, user.id);
  return new Map(
    [...byHall].map(([slug, friends]) => [
      slug,
      friends.map((friend) => ({ id: friend.id, name: shownName(friend), avatar: avatarSrc(friend.avatar_url) })),
    ]),
  );
});
