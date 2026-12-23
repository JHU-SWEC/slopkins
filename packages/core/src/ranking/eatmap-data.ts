// The eatmap's layout and data, shared by the profile's map (a client
// component) and the profile link preview image (rendered on the server).
import { addDays, formatDay } from "../dates";
import type { RankedPlate } from "./types";

/** How many months the map shows, this one included. */
export const MONTHS = 6;

export type MonthBlock = {
  label: string;
  /** Weekday of the 1st (0 = Sunday): how far down the first column it starts. */
  offset: number;
  /** Every day shown, YYYY-MM-DD (the current month stops at today). */
  days: string[];
  weeks: number;
};

/** The last MONTHS months up to today, each laid out as its own block of weeks. */
export function monthBlocks(today: string): MonthBlock[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: MONTHS }, (_, i) => {
    const first = new Date(Date.UTC(year, month - (MONTHS - 1 - i), 1));
    const iso = first.toISOString().slice(0, 10);
    const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const days = Array.from({ length }, (_, d) => addDays(iso, d)).filter((day) => day <= today);
    const offset = first.getUTCDay();
    return {
      label: formatDay(iso, { month: "short", weekday: undefined, day: undefined }),
      offset,
      days,
      weeks: Math.ceil((offset + days.length) / 7),
    };
  });
}

/** Plates within the map's months, grouped by the day they were eaten. */
export function platesByDay(plates: RankedPlate[], months: MonthBlock[], today: string) {
  const start = months[0].days[0];
  const byDay = new Map<string, RankedPlate[]>();
  for (const plate of plates) {
    if (plate.eaten_on < start || plate.eaten_on > today) continue;
    byDay.set(plate.eaten_on, [...(byDay.get(plate.eaten_on) ?? []), plate]);
  }
  return byDay;
}

/** How many of the days shown had a plate, and the longest run of them. */
export function eatmapStats(months: MonthBlock[], counts: Record<string, number>) {
  let active = 0;
  let longest = 0;
  let run = 0;
  for (const day of months.flatMap((block) => block.days)) {
    run = (counts[day] ?? 0) > 0 ? run + 1 : 0;
    if (run > 0) active++;
    longest = Math.max(longest, run);
  }
  return { active, longest };
}
