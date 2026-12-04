import { connection } from "next/server";
import { getDishScoresByFoodId } from "@/features/ranking/queries";
import { SCORE_RANGES } from "@/features/ranking/score";
import { todayISO } from "@/lib/dates";
import type { Hall } from "@/lib/halls";
import { servingNowIndex } from "@/lib/hours";
import { getMenus } from "@/lib/menus";
import { createClient } from "@/lib/supabase/server";

/** How many dishes a hall card names. */
const PICKS = 2;

/**
 * One line for a hall card naming the top-rated mains at the meal being served
 * now (or next), e.g. "Top-rated at lunch: Butter Chicken, Jerk Chicken".
 * Scores stay on the menu page; here they read as unexplained numbers.
 * Only liked-band dishes count as picks; with none, it renders nothing.
 * Levering has no meals, so it uses every kitchen's menu today.
 * Render in Suspense.
 */
export default async function ServingNow({ hall }: { hall: Hall }) {
  const top = await topPicks(hall, PICKS);
  if (!top) return null;

  return (
    <span className="mt-1.5 block text-sm text-gray-500 text-pretty">
      {top.label}: <span className="text-foreground">{top.picks.map((p) => p.name).join(", ")}</span>
    </span>
  );
}

/**
 * The hall's best liked-band mains at the meal being served now (or next),
 * best first, with a label like "Top-rated at lunch". Null when nothing
 * qualifies or the hall is done for the day. Calls connection().
 */
export async function topPicks(hall: Hall, count: number) {
  // "Now" depends on the clock, so render per request; the menu is cached.
  await connection();
  const tabs = await getMenus(hall, todayISO()).catch(() => null);
  if (!tabs) return null;

  const hasMeals = tabs.some((t) => t.meal !== null);
  const index = servingNowIndex(hall.slug, tabs);
  if (hasMeals && index < 0) return null; // done serving today
  const shown = hasMeals ? [tabs[index]] : tabs;
  const label = `Top-rated ${hasMeals ? `at ${tabs[index].label.toLowerCase()}` : "today"}`;

  // Mains only: sides and toppings ride along on good plates and would crowd out the real picks.
  const mains = new Map(shown.flatMap((t) => t.dishes.filter((d) => d.isMain).map((d) => [d.id, d.name])));
  const scores = await getDishScoresByFoodId(await createClient(), [...mains.keys()]).catch(() => ({}));
  const picks = Object.entries(scores)
    .map(([foodId, score]) => ({ name: mains.get(Number(foodId)) ?? "", ...score }))
    .filter((p) => p.name && p.score > SCORE_RANGES.liked.min)
    .sort((a, b) => b.score - a.score || b.plates - a.plates)
    .slice(0, count);
  return picks.length > 0 ? { label, picks } : null;
}
