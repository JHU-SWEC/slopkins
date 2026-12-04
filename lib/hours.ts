import type { HallMenu, HallSlug } from "@/lib/halls";

/*
 * When each hall serves, from Hopkins Dining's hours page
 * (https://studentaffairs.jhu.edu/dining/where-to-eat/hours-of-operation/).
 * Hardcoded: they change only between semesters. Holidays need no entry here:
 * Nutrislice posts no menu on days a hall is closed, so the hall shows "No menu
 * today". Times are New York time.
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
 * the BLC cafe) list when they're open. A hall missing here has no known hours
 * and is treated as open.
 */
const HOURS: Partial<Record<HallSlug, { meals: Record<Meal, Week> } | { open: Week }>> = {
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

/** A hall without meals (Levering's kitchens, the BLC cafe) today. */
export function openTiming(hall: HallSlug, now = new Date()): Timing {
  const hours = HOURS[hall];
  return timing(hours && "open" in hours ? hours.open : undefined, now);
}

/**
 * Today's tab for the meal being served now, or else the next one today that
 * has food. -1 when nothing is left today, and for halls without meals.
 */
export function servingNowIndex(hall: HallSlug, tabs: { meal: Meal | null; dishes: unknown[] }[], now = new Date()): number {
  const withFood = tabs
    .map((tab, index) => ({ index, timing: tab.meal && tab.dishes.length > 0 ? mealTiming(hall, tab.meal, now) : null }))
    .filter((t): t is { index: number; timing: Extract<Timing, { start: number }> } => t.timing !== null && "start" in t.timing);
  const serving = withFood.find((t) => t.timing.state === "now");
  if (serving) return serving.index;
  const next = withFood.filter((t) => t.timing.state === "later").sort((a, b) => a.timing.start - b.timing.start)[0];
  return next ? next.index : -1;
}

/** "7 am", "10:30 am", "12 pm". */
export function formatTime(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}
