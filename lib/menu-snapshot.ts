import { addDays } from "@slopkins/core/dates";
import { parseWeek, type NutrisliceWeek } from "./menu-parse";
import type { FullDish, MenuDish } from "@slopkins/core/menu-types";
import type { HallMenu } from "@slopkins/core/halls";

export const MENU_PAYLOAD_VERSION = 1;

export type SnapshotTab = {
  label: string;
  meal: HallMenu["meal"];
  menuTypeSlug: string;
  dishes: FullDish[];
  staples: number[];
  ambiguousFoodIds: number[];
  ambiguityScope?: "hall-date";
};

type Observation = { foodId: number; name: string };
export type ParsedMenuWeek = {
  dishes: Record<string, FullDish[]>;
  observations: Record<string, Observation[]>;
};

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readMenuWeek(raw: unknown, sunday: string, requestedDays?: readonly string[]): ParsedMenuWeek {
  if (!object(raw) || !Array.isArray(raw.days)) throw new Error("Nutrislice response has no days array");
  const dates = Array.from({ length: 7 }, (_, index) => addDays(sunday, index));
  const expected = new Set(dates);
  const observations: Record<string, Observation[]> = {};
  for (const day of raw.days) {
    if (!object(day) || typeof day.date !== "string" || !expected.has(day.date) || observations[day.date]) {
      throw new Error("Invalid or repeated Nutrislice service date");
    }
    if (!Array.isArray(day.menu_items)) throw new Error(`No items array for ${day.date}`);
    observations[day.date] = day.menu_items.flatMap((row): Observation[] => {
      if (!object(row)) throw new Error(`Invalid menu row for ${day.date}`);
      if (row.food != null) {
        if (!object(row.food) || !Number.isSafeInteger(row.food.id) || Number(row.food.id) <= 0 ||
            typeof row.food.name !== "string" || !row.food.name.trim()) {
          throw new Error(`Invalid food row for ${day.date}`);
        }
        return [{ foodId: Number(row.food.id), name: row.food.name.trim() }];
      }
      const header = typeof row.text === "string" && row.text.trim() !== "";
      if (header || row.is_station_header === true || row.is_section_title === true ||
          row.blank_line === true || row.is_holiday === true) return [];
      throw new Error(`Unknown menu row for ${day.date}`);
    });
  }
  if (!(requestedDays ?? dates).every((date) => observations[date])) throw new Error("Incomplete Nutrislice menu week");
  return { dishes: parseWeek(raw as NutrisliceWeek), observations };
}

export function ambiguousIds(items: readonly Observation[]) {
  const names = new Map<number, string>();
  const conflicts = new Set<number>();
  for (const { foodId, name } of items) {
    const previous = names.get(foodId);
    if (previous !== undefined && previous !== name) conflicts.add(foodId);
    names.set(foodId, name);
  }
  return [...conflicts];
}

export function makeSnapshotTab(menu: HallMenu, week: ParsedMenuWeek, date: string): SnapshotTab {
  const dishes = week.dishes[date] ?? [];
  return {
    label: menu.label,
    meal: menu.meal,
    menuTypeSlug: menu.menuTypeSlug,
    dishes,
    staples: staplesOf(week.dishes, dishes),
    ambiguousFoodIds: ambiguousIds(week.observations[date] ?? []),
  };
}

export function isSnapshotTabs(value: unknown, menus: readonly HallMenu[]): value is SnapshotTab[] {
  return Array.isArray(value) && value.length === menus.length && value.every((tab, i) =>
    object(tab) && tab.menuTypeSlug === menus[i].menuTypeSlug && tab.meal === menus[i].meal &&
    typeof tab.label === "string" && Array.isArray(tab.dishes) && Array.isArray(tab.staples) &&
    Array.isArray(tab.ambiguousFoodIds) && (tab.ambiguityScope === undefined || tab.ambiguityScope === "hall-date"),
  );
}

/** Fewest days with food in a week before "every day" means anything. */
const STAPLE_MIN_DAYS = 3;
/** With fewer dishes than this left over, the staples are the menu itself (Levering's kitchens). */
const MIN_DAILY_DISHES = 3;

/** The day's dishes that are served on every day of the week that has food. */
export function staplesOf(week: Record<string, MenuDish[]>, dishes: MenuDish[]): number[] {
  const days = Object.values(week).filter((day) => day.length > 0);
  if (days.length < STAPLE_MIN_DAYS || dishes.length === 0) return [];
  const daySets = days.map((day) => new Set(day.map((dish) => dish.id)));
  const ids = [...new Set(dishes.map((dish) => dish.id))];
  const staples = ids.filter((id) => daySets.every((set) => set.has(id)));
  return ids.length - staples.length < MIN_DAILY_DISHES ? [] : staples;
}
