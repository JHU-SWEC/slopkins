import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, formatDay, todayISO, weekStart } from "../dates";
import { formatScore, SCORE_RANGES } from "../ranking/score";

/** A dish or hall needs this many ranked plates to win anything. */
const MIN_PLATES = 3;
/** Most divisive needs at least this gap between a dish's lowest and highest plate. */
const MIN_SPREAD = 3;

export type Award = {
  name: string;
  /** The hall's name, when all of its plates came from one hall. */
  hall: string | null;
  /** The hall most of its plates came from (Top hall links to its menu). */
  hallSlug: string | null;
  score: number;
  plates: number;
  low: number;
  high: number;
};

export type WeeklyAwards = {
  /** The Sunday and Saturday the awards cover, YYYY-MM-DD. */
  start: string;
  end: string;
  /** This week had nothing to award yet, so these are last week's winners. */
  lastWeek: boolean;
  /** Highest-scoring dish, if it's in the liked band. */
  best: Award | null;
  /** Lowest-scoring dish, if it's below the liked band. A "slop" rated 8 isn't slop. */
  slop: Award | null;
  /** The dish with the widest range of plate scores, if people really disagree. */
  divisive: Award | null;
  /** Highest average plate, only when at least two halls qualify. */
  topHall: Award | null;
};

type Row = {
  score: number;
  meals: {
    eaten_on: string;
    dining_halls: { name: string; slug: string } | null;
    meal_dishes: { dishes: { id: number; name: string } | null }[];
  };
};

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Awards for this week (Sunday to Saturday, like Nutrislice's menu weeks), or
 * last week's winners while this week has nothing to award yet. Both weeks
 * come back in one query and are split here.
 *
 * Reads two weeks of plates and groups them here. If that gets large, move it
 * into a SQL function.
 */
export async function getWeeklyAwards(supabase: SupabaseClient): Promise<WeeklyAwards | null> {
  const start = weekStart(todayISO());
  const lastStart = addDays(start, -7);
  const { data } = await supabase
    .from("plate_rankings")
    .select("score, meals!inner(eaten_on, dining_halls(name, slug), meal_dishes(dishes(id, name)))")
    .gte("meals.eaten_on", lastStart)
    .overrideTypes<Row[], { merge: false }>();
  const rows = data ?? [];

  const thisWeek = awardsFor(rows.filter((r) => r.meals.eaten_on >= start));
  if (thisWeek) return { start, end: addDays(start, 6), lastWeek: false, ...thisWeek };
  const previous = awardsFor(rows.filter((r) => r.meals.eaten_on < start));
  if (previous) return { start: lastStart, end: addDays(start, -1), lastWeek: true, ...previous };
  return null;
}

/**
 * Best dish, slop, most divisive and top hall from one week's plates. A dish's
 * score is the average of the plates it was on, like dish_scores. Deleted
 * meals drop out through meals RLS. Null when no award qualifies.
 */
function awardsFor(rows: Row[]): Omit<WeeklyAwards, "start" | "end" | "lastWeek"> | null {
  type Tally = { name: string; halls: Map<string, { name: string; plates: number }>; scores: number[] };
  const dishes = new Map<number, Tally>();
  const halls = new Map<string, Tally>();
  const add = <K,>(map: Map<K, Tally>, key: K, name: string, score: number, hall: Row["meals"]["dining_halls"]) => {
    const entry: Tally = map.get(key) ?? { name, halls: new Map(), scores: [] };
    entry.scores.push(score);
    if (hall) {
      const h = entry.halls.get(hall.slug) ?? { name: hall.name, plates: 0 };
      h.plates++;
      entry.halls.set(hall.slug, h);
    }
    map.set(key, entry);
  };
  for (const { score: raw, meals } of rows) {
    const score = Number(raw);
    const hall = meals.dining_halls;
    if (hall) add(halls, hall.slug, hall.name, score, hall);
    for (const { dishes: dish } of meals.meal_dishes) {
      if (dish) add(dishes, dish.id, dish.name, score, hall);
    }
  }

  const toAward = (t: Tally, showHall: boolean): Award => {
    const byPlates = [...t.halls.entries()].sort((a, b) => b[1].plates - a[1].plates);
    return {
      name: t.name,
      // Name the hall only when every plate came from the same one.
      hall: showHall && byPlates.length === 1 ? byPlates[0][1].name : null,
      hallSlug: byPlates[0]?.[0] ?? null,
      score: avg(t.scores),
      plates: t.scores.length,
      low: Math.min(...t.scores),
      high: Math.max(...t.scores),
    };
  };
  const eligible = [...dishes.values()].filter((d) => d.scores.length >= MIN_PLATES).map((d) => toAward(d, true));
  // On a tie, the dish more people ate wins.
  const best = eligible.toSorted((a, b) => b.score - a.score || b.plates - a.plates)[0];
  const worst = eligible.toSorted((a, b) => a.score - b.score || b.plates - a.plates)[0];
  const liked = SCORE_RANGES.liked.min;
  const bestShown = best && best.score > liked ? best : null;
  const slopShown = worst && worst.score <= liked && worst !== best ? worst : null;
  // A different dish from the other two, so each row says something new.
  const divisive = eligible
    .filter((d) => d !== bestShown && d !== slopShown && d.high - d.low >= MIN_SPREAD)
    .toSorted((a, b) => b.high - b.low - (a.high - a.low) || b.plates - a.plates)[0];
  const hallAwards = [...halls.values()]
    .filter((h) => h.scores.length >= MIN_PLATES)
    .map((h) => toAward(h, false))
    .toSorted((a, b) => b.score - a.score);

  const awards = {
    best: bestShown,
    slop: slopShown,
    divisive: divisive ?? null,
    topHall: hallAwards.length >= 2 ? hallAwards[0] : null,
  };
  return Object.values(awards).some(Boolean) ? awards : null;
}

/** One line of Slop of the Week. */
export type AwardRow = { label: string; emoji: string; award: Award; detail: string; /** Top hall opens its menu. */ hallSlug?: string };

export function awardRows(awards: WeeklyAwards): AwardRow[] {
  const { best, slop, divisive, topHall } = awards;
  const dish = (award: Award) => [award.hall, plateCount(award.plates)].filter(Boolean).join(" · ");
  return [
    ...(best ? [{ label: "Best dish", emoji: "🏆", award: best, detail: dish(best) }] : []),
    ...(slop ? [{ label: "Slop of the week", emoji: "🗑️", award: slop, detail: dish(slop) }] : []),
    ...(divisive ? [{
      label: "Most divisive", emoji: "🌶️", award: divisive,
      detail: [`Rated ${formatScore(divisive.low)} to ${formatScore(divisive.high)}`, divisive.hall].filter(Boolean).join(" · "),
    }] : []),
    ...(topHall ? [{
      label: "Top hall", emoji: "🏟️", award: topHall, detail: plateCount(topHall.plates), hallSlug: topHall.hallSlug ?? undefined,
    }] : []),
  ];
}

/** When the awards' week ends, and its dates: "Nov 29 – Dec 5", or "Dec 6 – 12" within one month. */
export function awardsWeek({ start, end, lastWeek }: WeeklyAwards) {
  const sameMonth = start.slice(5, 7) === end.slice(5, 7);
  return {
    ends: lastWeek ? "Last week" : end === todayISO() ? "Ends today" : "Ends Saturday",
    range: `${formatDay(start, { weekday: undefined })} – ${formatDay(end, { weekday: undefined, month: sameMonth ? undefined : "short" })}`,
  };
}

/** "1 plate", "3 plates". */
export const plateCount = (n: number) => (n === 1 ? "1 plate" : `${n} plates`);

/** A dish as Explore lists it: its community score and where it's eaten. */
export type DishListing = {
  id: number;
  name: string;
  /** Average plate score (dish_scores), or null if nobody has ranked it. */
  score: number | null;
  plates: number;
  /** The hall most of its plates came from, else where it was last served. */
  hallSlug: string | null;
};

/**
 * Find dishes by name. Names that start with what you typed come first, then
 * ones that contain it as a word; within each, ranked dishes before unranked,
 * more plates first.
 */
export async function searchDishes(
  supabase: SupabaseClient, query: string, limit = 25, { orThrow = false } = {},
): Promise<DishListing[]> {
  // Same cleanup as people search: no characters with meaning in the filter.
  const term = query.trim().replace(/[^\p{L}\p{N} _'-]/gu, "").slice(0, 50);
  if (!term) return [];

  const { data, error } = await supabase
    .from("dishes")
    .select("id, name, dish_scores(avg_score, num_rankings)")
    .ilike("name", `%${term}%`)
    .order("name")
    .limit(100);
  if (error && orThrow) throw error;

  const lower = term.toLowerCase();
  const tier = (name: string) => {
    const n = name.toLowerCase();
    return n === lower ? 0 : n.startsWith(lower) ? 1 : n.includes(` ${lower}`) ? 2 : 3;
  };
  const found = (data ?? [])
    .map((row) => {
      const score = (Array.isArray(row.dish_scores) ? row.dish_scores[0] : row.dish_scores) as
        | { avg_score: number | null; num_rankings: number | null }
        | null
        | undefined;
      return {
        id: row.id,
        name: row.name,
        score: score?.avg_score == null ? null : Number(score.avg_score),
        plates: Number(score?.num_rankings ?? 0),
      };
    })
    .sort((a, b) => tier(a.name) - tier(b.name) || b.plates - a.plates || a.name.localeCompare(b.name))
    .slice(0, limit);

  const halls = await dishHalls(
    supabase,
    found.map((d) => d.id),
  );
  return found.map((d) => ({ ...d, hallSlug: halls.get(d.id) ?? null }));
}

/**
 * Each dish's hall: the one most of its plates came from (as Top hall picks
 * it), or for a dish nobody has ranked, the last hall that served it.
 */
async function dishHalls(supabase: SupabaseClient, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const [{ data: plates }, { data: places }] = await Promise.all([
    // meals!inner drops dishes on deleted meals (meals RLS).
    supabase.from("meal_dishes").select("dish_id, meals!inner(dining_halls(slug))").in("dish_id", ids),
    supabase.from("dish_places").select("dish_id, hall_slug").in("dish_id", ids),
  ]);

  const counts = new Map<number, Map<string, number>>();
  for (const row of (plates ?? []) as { dish_id: number; meals: unknown }[]) {
    const meal = (Array.isArray(row.meals) ? row.meals[0] : row.meals) as
      | { dining_halls: { slug: string } | { slug: string }[] | null }
      | null;
    const hall = Array.isArray(meal?.dining_halls) ? meal.dining_halls[0] : meal?.dining_halls;
    if (!hall) continue;
    const byHall = counts.get(row.dish_id) ?? new Map<string, number>();
    byHall.set(hall.slug, (byHall.get(hall.slug) ?? 0) + 1);
    counts.set(row.dish_id, byHall);
  }

  const halls = new Map<number, string>();
  for (const place of places ?? []) {
    if (place.dish_id !== null && place.hall_slug) halls.set(place.dish_id, place.hall_slug);
  }
  for (const [id, byHall] of counts) {
    halls.set(id, [...byHall.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  }
  return halls;
}
