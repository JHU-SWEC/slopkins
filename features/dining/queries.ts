import { SCORE_RANGES } from "@/features/ranking/score";
import { addDays, todayISO, weekStart } from "@/lib/dates";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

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
export async function getWeeklyAwards(supabase: Supabase): Promise<WeeklyAwards | null> {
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
