// How a hall's menu is laid out: the lists it's split into, the ways to sort
// it, and the line saying whether it's being served now.
import type { HallSlug } from "../halls";
import { stationLabel } from "../halls";
import { formatTime, mealTiming, openTiming } from "../hours";
import type { MenuDish, MenuTab, Nutrition } from "../menu-types";
import { nutritionFor, type Basis } from "../nutrition";
import type { DishScore } from "../ranking/queries";
import { SCORE_RANGES } from "../ranking/score";

export type SortKey = "menu" | "calories" | "protein" | "carbs" | "fat" | "sugar" | "fiber" | "sodium";

// With macros on, the menu can be ranked by a nutrient instead (best first).
export const SORTS: { key: SortKey; label: string; unit: string; desc: boolean }[] = [
  { key: "menu", label: "Best first", unit: "", desc: false },
  { key: "protein", label: "Most protein", unit: "g protein", desc: true },
  { key: "calories", label: "Fewest calories", unit: " cal", desc: false },
  { key: "carbs", label: "Fewest carbs", unit: "g carbs", desc: false },
  { key: "fat", label: "Least fat", unit: "g fat", desc: false },
  { key: "sugar", label: "Least sugar", unit: "g sugar", desc: false },
  { key: "fiber", label: "Most fiber", unit: "g fiber", desc: true },
  { key: "sodium", label: "Least sodium", unit: "mg sodium", desc: false },
];

/** How many picks the sentence names before "and 2 more". */
const SENTENCE_NAMES = 3;
// "Best today": at most this many of the day's mains, all scored in the liked band.
const BEST_COUNT = 5;

function byStation(dishes: MenuDish[]): [string, MenuDish[]][] {
  const groups = new Map<string, MenuDish[]>();
  for (const dish of dishes) groups.set(dish.station, [...(groups.get(dish.station) ?? []), dish]);
  return [...groups];
}

/**
 * Today's line under the meals, from the hall's hours: "Serving until 2 pm",
 * "Starts at 5 pm", "Ended". The day picker beside it already says "Today", so
 * these don't repeat it. Kitchens and the cafe go by the hall's opening hours,
 * the student center's stalls by their own.
 */
export function mealStatus(hall: HallSlug, tab: MenuTab) {
  const timing = tab.meal === null ? openTiming(hall, tab.menuTypeSlug) : mealTiming(hall, tab.meal);
  switch (timing.state) {
    case "unknown":
      return "Open";
    case "now":
      return tab.meal === null ? `Open until ${formatTime(timing.end)}` : `Serving until ${formatTime(timing.end)}`;
    case "later":
      return tab.meal === null ? `Opens at ${formatTime(timing.start)}` : `Starts at ${formatTime(timing.start)}`;
    case "ended":
      return tab.meal === null ? "Closed for today" : "Ended";
    case "none":
      return tab.meal === null ? "Closed today" : "Not served today";
  }
}

export type Sections = {
  /**
   * The big lists up top: "Best today" (when anything earns it), then the other
   * mains. `byStation`: the list is one station's (its title, or the tab's only
   * station), so its rows don't repeat the station name. No title: no heading.
   */
  headline: { title: string; dishes: MenuDish[]; byStation?: boolean }[];
  /** Sides, desserts and drinks by station, in menu order. */
  rest: [string, MenuDish[]][];
  /** Staples by station, in menu order. */
  staples: [string, MenuDish[]][];
  staplesCount: number;
  empty: boolean;
};

/**
 * Splits a tab into the three lists. Each dish shows once, at its first
 * station. Searching keeps the same lists, filtered. A nutrient sort ranks
 * everything that changes day to day in one list.
 */
export function buildSections(
  tab: MenuTab,
  scores: Record<number, DishScore>,
  query: string,
  sortKey: SortKey,
  basis: Basis,
  /** "today", or the weekday being browsed; null for a menu that never changes. */
  dayWord: string | null,
  stationFilter: string | null,
): Sections {
  const search = query.trim().toLowerCase();
  const staples = new Set(tab.staples);
  const candidates = stationFilter ? tab.dishes.filter((dish) => dish.station === stationFilter) : tab.dishes;
  const unique = [...new Map(candidates.map((dish) => [dish.id, dish])).values()].filter(
    (dish) =>
      stationFilter !== null ||
      !search ||
      dish.name.toLowerCase().includes(search) ||
      dish.station.toLowerCase().includes(search) ||
      stationLabel(dish.station, tab.meal).toLowerCase().includes(search),
  );
  // Everyday stations stay under "Always here", even rated ones, so the lists
  // up top only hold what's new today.
  const daily = unique.filter((dish) => !staples.has(dish.id));
  const always = unique.filter((dish) => staples.has(dish.id));

  let headline: Sections["headline"];
  let rest: MenuDish[];
  if (sortKey !== "menu") {
    const sort = SORTS.find((s) => s.key === sortKey)!;
    const key = sortKey as keyof Nutrition;
    const ranked = [...daily].sort((a, b) => {
      const x = nutritionFor(a, basis)[key];
      const y = nutritionFor(b, basis)[key];
      if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
      return (x - y) * (sort.desc ? -1 : 1);
    });
    headline = [{ title: sort.label, dishes: ranked }];
    rest = [];
  } else {
    // "Best today": the day's top-scored mains, only ones people liked (7+).
    // The other mains follow in menu order.
    const mains = daily.filter((dish) => dish.isMain);
    const best = mains
      .filter((dish) => (scores[dish.id]?.score ?? -1) >= SCORE_RANGES.liked.min)
      .sort((a, b) => scores[b.id].score - scores[a.id].score)
      .slice(0, BEST_COUNT);
    const others = mains.filter((dish) => !best.includes(dish));
    // Every dish a main (the BLC cafe): "Mains" would be the whole menu in one
    // list, so the mains go by station instead. A tab with one station needs
    // no heading for it, except to set the rest apart from "Top rated".
    const stations = byStation(others);
    const mainSections: Sections["headline"] = mains.length < daily.length
      ? [{ title: "Mains", dishes: others }]
      : stations.length === 1
        ? [{ title: best.length > 0 ? "On the menu" : "", dishes: others, byStation: true }]
        : stations.map(([station, dishes]) => ({ title: stationLabel(station, tab.meal), dishes, byStation: true }));
    headline = [
      { title: dayWord === null ? "Top rated" : dayWord === "today" ? "Best today" : `Best on ${dayWord}`, dishes: best },
      ...mainSections,
    ].filter((section) => section.dishes.length > 0);
    rest = daily.filter((dish) => !dish.isMain);
    // No mains at all (a dessert-only kitchen): the rest becomes the headline.
    if (mains.length === 0 && rest.length > 0) {
      headline = [{ title: "On the menu", dishes: rest }];
      rest = [];
    }
  }

  return {
    headline,
    rest: byStation(rest),
    staples: byStation(always),
    staplesCount: always.length,
    empty: unique.length === 0,
  };
}

/** "Butter Chicken, Garlic Naan & 2 more" */
export function plateSentence(names: string[]) {
  const shown = names.length > SENTENCE_NAMES + 1 ? names.slice(0, SENTENCE_NAMES) : names;
  const more = names.length - shown.length;
  const list = more > 0 ? [...shown, `${more} more`] : shown;
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} & ${list.at(-1)}`;
}
