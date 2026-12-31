import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { CLOSED, hallStatus } from "@/features/dining/hall-status";
import { normalizeName } from "@/features/plate-scan/names";
import { getDishScoresByFoodId } from "@slopkins/core/ranking/queries";
import { SCORE_RANGES } from "@slopkins/core/ranking/score";
import { todayISO } from "@slopkins/core/dates";
import type { Hall } from "@slopkins/core/halls";
import { hasStallHours, openTiming, servingNowIndex } from "@slopkins/core/hours";
import { getMenus } from "@/lib/menus";
import { createClient } from "@/lib/supabase/server";

/** How many dishes a hall card names. */
const PICKS = 2;
/**
 * Plates a dish needs before it can be a hall's pick. 1 for now, while there
 * are few rankings, so every hall shows a score; raise to 3 (as the weekly
 * awards use) once most halls have dishes on 3+ plates.
 */
const MIN_PICK_PLATES = 1;

/**
 * One line for a hall card naming the top-rated mains at the meal being served
 * now (or next), e.g. "Top-rated at lunch: Butter Chicken, Jerk Chicken".
 * Scores stay on the menu page; here they read as unexplained numbers.
 * Only liked-band dishes on at least MIN_PICK_PLATES plates count as picks;
 * with none, it renders nothing. A hall done for the day says "Closed".
 * Levering has no meals, so it uses every kitchen's menu today.
 * Render in Suspense.
 */
export default async function ServingNow({ hall }: { hall: Hall }) {
  const [{ status }, top] = await Promise.all([hallStatus(hall), topPicks(hall, PICKS)]);
  if (status === CLOSED) return <span className="mt-1.5 block text-sm text-gray-500">{CLOSED}</span>;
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
 * qualifies or the hall is done for the day. Calls connection(). Scores are
 * read with the visitor's cookies unless you pass a client.
 */
export async function topPicks(hall: Hall, count: number, supabase?: SupabaseClient) {
  // "Now" depends on the clock, so render per request; the menu is cached.
  await connection();
  const tabs = await getMenus(hall, todayISO()).catch(() => null);
  if (!tabs) return null;

  const hasMeals = tabs.some((t) => t.meal !== null);
  const index = servingNowIndex(hall.slug, tabs);
  if (hasMeals && index < 0) return null; // done serving today
  // Halls without meals (Levering, the BLC cafe, the student center) have no
  // "done serving" index, so check their hours: after closing, nothing is a pick.
  if (!hasMeals) {
    const open = openTiming(hall.slug);
    if (open.state === "ended" || open.state === "none") return null;
  }
  // At the student center only stalls open now or later today count.
  const shown = hasMeals
    ? [tabs[index]]
    : hasStallHours(hall.slug)
      ? tabs.filter((t) => ["now", "later"].includes(openTiming(hall.slug, t.menuTypeSlug).state))
      : tabs;
  const label = `Top-rated ${hasMeals ? `at ${tabs[index].label.toLowerCase()}` : "today"}`;

  // Mains only: sides and toppings ride along on good plates and would crowd out the real picks.
  const mains = new Map(shown.flatMap((t) => t.dishes.filter((d) => d.isMain).map((d) => [d.id, d.name])));
  const scores = await getDishScoresByFoodId(supabase ?? (await createClient()), [...mains.keys()]).catch(() => ({}));
  // Nutrislice sometimes has one dish under two food ids ("Char Grilled" and
  // "Char-Grilled Chicken Thighs"), so merge by name: best score, plates summed.
  const byName = new Map<string, { name: string; score: number; plates: number }>();
  for (const [foodId, s] of Object.entries(scores)) {
    const name = mains.get(Number(foodId));
    if (!name) continue;
    const key = normalizeName(name);
    const prev = byName.get(key);
    if (!prev) byName.set(key, { name, score: s.score, plates: s.plates });
    else
      byName.set(key, {
        ...(s.score > prev.score ? { name, score: s.score } : { name: prev.name, score: prev.score }),
        plates: prev.plates + s.plates,
      });
  }
  const picks = [...byName.values()]
    .filter((p) => p.score > SCORE_RANGES.liked.min && p.plates >= MIN_PICK_PLATES)
    .sort((a, b) => b.score - a.score || b.plates - a.plates)
    .slice(0, count);
  return picks.length > 0 ? { label, picks } : null;
}
