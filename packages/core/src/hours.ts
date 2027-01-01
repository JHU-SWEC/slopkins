import type { HallMenu, HallSlug } from "./halls";

/*
 * When each hall serves, from Hopkins Dining's hours page
 * (https://studentaffairs.jhu.edu/dining/where-to-eat/hours-of-operation/).
 * Hardcoded: they change only between semesters. Holidays need no entry here:
 * Nutrislice posts no menu on days a hall is closed, so the hall shows
 * "Closed". Times are New York time.
 */

type Meal = NonNullable<HallMenu["meal"]>;
/** Minutes after midnight: [opens, closes). */
type Span = readonly [number, number];
/** Sunday first; null: closed that day. */
type Week = readonly (Span | null)[];

const at = (hour: number, minute = 0) => hour * 60 + minute;
const weekdays = (span: Span): Week => [null, span, span, span, span, span, null];
const everyDay = (span: Span): Week => [span, span, span, span, span, span, span];

/**
 * Halls with meals list each meal's hours; halls without (Levering's kitchens,
 * the BLC cafe) list when they're open; the student center lists each stall's,
 * by tab slug. A hall missing here has no known hours and is treated as open.
 */
const HOURS: Partial<Record<HallSlug, { meals: Record<Meal, Week> } | { open: Week } | { stalls: Record<string, Week> }>> = {
  // Hopkins Café. Breakfast runs on as continental breakfast until 11. Weekend
  // brunch (Sat from 9, Sun from 10) is the lunch menu. Lite lunch (3–5) isn't
  // a menu of its own, so it isn't listed.
  ffc: {
    meals: {
      breakfast: weekdays([at(7), at(11)]),
      lunch: [[at(10), at(14)], [at(11), at(14)], [at(11), at(14)], [at(11), at(14)], [at(11), at(14)], [at(11), at(14)], [at(9), at(14)]],
      dinner: [[at(17), at(22)], [at(17), at(22)], [at(17), at(22)], [at(17), at(22)], [at(17), at(22)], [at(17), at(20)], [at(17), at(20)]],
    },
  },
  nolans: {
    meals: {
      breakfast: weekdays([at(7), at(11)]),
      lunch: everyDay([at(11), at(14)]),
      dinner: [[at(17), at(20)], [at(17), at(21)], [at(17), at(21)], [at(17), at(21)], [at(17), at(21)], [at(17), at(21)], [at(17), at(20)]],
    },
  },
  levering: { open: weekdays([at(11), at(20)]) },
  // Daily Grind in Brody Learning Commons. Not on Hopkins Dining's hours page:
  // these are from the cafe's own listing.
  blc: { open: [[at(11), at(21)], [at(8), at(21)], [at(8), at(21)], [at(8), at(21)], [at(8), at(21)], [at(8), at(19)], [at(10), at(17)]] },
  // The Bloomberg Student Center's stalls (lib/stuce-menu.ts).
  stuce: {
    stalls: {
      "bsc-connies": [[at(11, 30), at(22, 30)], ...weekdays([at(10), at(22, 30)]).slice(1, 6), [at(11, 30), at(22, 30)]],
      "bsc-lucky-danger": [[at(11), at(20)], ...weekdays([at(11), at(21)]).slice(1, 6), [at(11), at(20)]],
      "bsc-mos-place": [null, null, [at(12), at(21)], [at(12), at(21)], [at(12), at(21, 30)], [at(12), at(21, 30)], [at(15), at(21)]],
      "bsc-koshary": [null, [at(11), at(20, 30)], [at(11), at(20, 30)], [at(11), at(20, 30)], [at(11), at(20, 30)], [at(11), at(18, 30)], null],
      "bsc-kitsch": [null, ...weekdays([at(7, 30), at(19)]).slice(1, 6), [at(10), at(17)]],
      "bsc-bento-sushi": [[at(11), at(19)], ...weekdays([at(11), at(19)]).slice(1, 6), null],
      "bsc-any-day-now": weekdays([at(8), at(17)]),
    },
  },
};

/**
 * Where something stands today: serving or open now, starting later, ended,
 * not at all today ("none"), or "unknown" for a hall without posted hours.
 * start and end are minutes after midnight, for "until 2 pm" and "at 5 pm".
 */
export type Timing =
  | { state: "now" | "later" | "ended"; start: number; end: number }
  | { state: "none" | "unknown" };

const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as const;

/** The day of the week (Sunday 0) and minutes after midnight, in New York. */
function clock(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { day: WEEKDAY[parts.weekday as keyof typeof WEEKDAY], minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function timing(week: Week | undefined, now: Date): Timing {
  if (!week) return { state: "unknown" };
  const { day, minutes } = clock(now);
  const span = week[day];
  if (!span) return { state: "none" };
  const [start, end] = span;
  return { state: minutes < start ? "later" : minutes < end ? "now" : "ended", start, end };
}

/** A meal at a hall today. */
export function mealTiming(hall: HallSlug, meal: Meal, now = new Date()): Timing {
  const hours = HOURS[hall];
  return timing(hours && "meals" in hours ? hours.meals[meal] : undefined, now);
}

/**
 * A hall without meals (Levering's kitchens, the BLC cafe) today. Pass a tab
 * for one student center stall; without one, the student center is open while
 * any stall is (until the last of those closes), or opens with the first one.
 */
export function openTiming(hall: HallSlug, menuTypeSlug?: string, now = new Date()): Timing {
  const hours = HOURS[hall];
  if (!hours || "meals" in hours) return { state: "unknown" };
  if ("open" in hours) return timing(hours.open, now);
  if (menuTypeSlug) return timing(hours.stalls[menuTypeSlug], now);
  return combined(Object.values(hours.stalls).map((week) => timing(week, now)));
}

/** Whether a tab of the hall's has hours of its own (the student center's stalls). */
export function hasStallHours(hall: HallSlug) {
  const hours = HOURS[hall];
  return !!hours && "stalls" in hours;
}

function combined(timings: Timing[]): Timing {
  const spans = timings.filter((t): t is Extract<Timing, { start: number }> => "start" in t);
  const now = spans.filter((t) => t.state === "now");
  if (now.length) return { state: "now", start: Math.min(...now.map((t) => t.start)), end: Math.max(...now.map((t) => t.end)) };
  const later = spans.filter((t) => t.state === "later").sort((a, b) => a.start - b.start)[0];
  if (later) return later;
  if (spans.length) return { state: "ended", start: Math.min(...spans.map((t) => t.start)), end: Math.max(...spans.map((t) => t.end)) };
  return timings.length ? { state: "none" } : { state: "unknown" };
}

/**
 * Today's tab for the meal being served now, or else the next one today that
 * has food; at the student center, the stall open now or opening next. -1 when
 * nothing is left today, and for other halls without meals.
 */
export function servingNowIndex(
  hall: HallSlug,
  tabs: { meal: Meal | null; menuTypeSlug: string; dishes: unknown[] }[],
  now = new Date(),
): number {
  const stalls = hasStallHours(hall);
  const tabTiming = (tab: (typeof tabs)[number]) =>
    tab.dishes.length === 0 ? null
    : tab.meal ? mealTiming(hall, tab.meal, now)
    : stalls ? openTiming(hall, tab.menuTypeSlug, now)
    : null;
  const withFood = tabs
    .map((tab, index) => ({ index, timing: tabTiming(tab) }))
    .filter((t): t is { index: number; timing: Extract<Timing, { start: number }> } => t.timing !== null && "start" in t.timing);
  const serving = withFood.find((t) => t.timing.state === "now");
  if (serving) return serving.index;
  const next = withFood.filter((t) => t.timing.state === "later").sort((a, b) => a.timing.start - b.timing.start)[0];
  return next ? next.index : -1;
}

/**
 * Today's tab for the meal that started most recently, still on or not: the
 * one you'd be logging, since people log after they eat. -1 before the first
 * meal of the day, and at halls without meals.
 */
export function lastStartedIndex(
  hall: HallSlug,
  tabs: { meal: Meal | null; dishes: unknown[] }[],
  now = new Date(),
): number {
  let last = { index: -1, start: -1 };
  tabs.forEach((tab, index) => {
    if (!tab.meal || tab.dishes.length === 0) return;
    const timing = mealTiming(hall, tab.meal, now);
    if ((timing.state === "now" || timing.state === "ended") && timing.start > last.start) last = { index, start: timing.start };
  });
  return last.index;
}

/** Whether none of these meals has started yet today (so the last one eaten was yesterday's). */
export function beforeFirstMeal(hall: HallSlug, tabs: { meal: Meal | null }[], now = new Date()) {
  const states = tabs.flatMap((tab) => (tab.meal ? [mealTiming(hall, tab.meal, now).state] : []));
  return states.includes("later") && !states.includes("now") && !states.includes("ended");
}

/** "7 am", "10:30 am", "12 pm". */
export function formatTime(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}
