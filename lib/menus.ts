// A day's menu for a hall, from Nutrislice. Each menu's week is fetched once
// and cached (see getWeek), since menus rarely change and Nutrislice is slow.
// Server-only: Nutrislice doesn't allow browser requests (no CORS).
import "server-only";
import { cacheLife } from "next/cache";
import { currentMeal, weekStart } from "@/lib/dates";
import type { Hall, HallMenu } from "@/lib/halls";
import { parseWeek, weekUrl, type DishDetails, type FullDish, type MenuDish, type NutrisliceWeek } from "@/lib/menu-parse";

export type { DishDetails, FullDish, MenuDish, Nutrition } from "@/lib/menu-parse";

export type MenuTab<Dish extends MenuDish = MenuDish> = {
  label: string;
  meal: HallMenu["meal"];
  menuTypeSlug: string;
  dishes: Dish[];
  /**
   * Food ids served every day this week at this meal: the salad bar, cereal,
   * yogurt. The menu tucks them under "Always here" so the day's real dishes
   * stand out. Empty when nearly all of it never changes (Levering's kitchens).
   */
  staples: number[];
};

/**
 * Every tab on the hall's menu page, with the dishes for a YYYY-MM-DD date.
 * Dishes include their label details; use listMenus for what the browser gets.
 */
export async function getMenus(hall: Hall, date: string): Promise<MenuTab<FullDish>[]> {
  return Promise.all(
    hall.menus.map(async (menu) => {
      // The whole week is one cached fetch, so finding staples costs nothing extra.
      const week = await getWeek(hall.schoolSlug, menu.menuTypeSlug, weekStart(date));
      const dishes = week[date] ?? [];
      return {
        label: menu.label,
        meal: menu.meal,
        menuTypeSlug: menu.menuTypeSlug,
        dishes,
        staples: staplesOf(week, dishes),
      };
    }),
  );
}

/** Fewest days with food in a week before "every day" means anything. */
const STAPLE_MIN_DAYS = 3;
/** With fewer dishes than this left over, the staples are the menu itself (Levering's kitchens). */
const MIN_DAILY_DISHES = 3;

/** The day's dishes that are served on every day of the week that has food. */
function staplesOf(week: Record<string, MenuDish[]>, dishes: MenuDish[]): number[] {
  const days = Object.values(week).filter((day) => day.length > 0);
  if (days.length < STAPLE_MIN_DAYS || dishes.length === 0) return [];
  const daySets = days.map((day) => new Set(day.map((dish) => dish.id)));
  const ids = [...new Set(dishes.map((dish) => dish.id))];
  const staples = ids.filter((id) => daySets.every((set) => set.has(id)));
  return ids.length - staples.length < MIN_DAILY_DISHES ? [] : staples;
}

/**
 * Every day's dishes for one menu, Sunday to Saturday, keyed by YYYY-MM-DD.
 * Nutrislice only serves whole weeks (about 5 MB, 1-1.5 s per menu), so the
 * week is cached by its Sunday: every day and every visitor that week share
 * one fetch. Only the parsed dishes are kept, not the raw response.
 * Failed fetches throw, and errors aren't cached, so the next visit retries.
 */
/**
 * Today's tab for the meal being served now, or the next meal that has food.
 * -1 when no meal is left today. Halls without meals (Levering) return -1 too.
 */
export function servingNowIndex(tabs: MenuTab[], now = new Date()): number {
  const order = ["breakfast", "lunch", "dinner"] as const;
  for (const meal of order.slice(order.indexOf(currentMeal(now)))) {
    const index = tabs.findIndex((t) => t.meal === meal && t.dishes.length > 0);
    if (index >= 0) return index;
  }
  return -1;
}

/** The menu for the browser's list: each dish without its label details. */
export function listMenus(tabs: MenuTab<FullDish>[]): MenuTab[] {
  return tabs.map((tab) => ({
    ...tab,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- pulled out to drop it
    dishes: tab.dishes.map(({ ingredients, ...dish }) => dish),
  }));
}

/** One dish's label details for a day at a hall, or null if it isn't on that day's menu. */
export async function getDishDetails(hall: Hall, date: string, foodId: number): Promise<DishDetails | null> {
  for (const tab of await getMenus(hall, date)) {
    const dish = tab.dishes.find((d) => d.id === foodId);
    if (dish) return { ingredients: dish.ingredients };
  }
  return null;
}

async function getWeek(
  schoolSlug: string,
  menuTypeSlug: string,
  sunday: string,
): Promise<Record<string, FullDish[]>> {
  "use cache";
  // Refreshed in the background after an hour, in case the hall edits it.
  cacheLife("hours");
  const res = await fetch(weekUrl(schoolSlug, menuTypeSlug, sunday));
  if (!res.ok) throw new Error(`Nutrislice returned ${res.status} for ${menuTypeSlug}`);
  const week = (await res.json()) as NutrisliceWeek;
  return parseWeek(week);
}
