// Fetches FFC and Nolan's meal menus from Nutrislice for the plate-scan
// scripts, parsed exactly like the app (lib/menu-parse.ts).
import { addDays, todayISO, weekStart } from "@/lib/dates";
import { halls } from "@/lib/halls";
import { parseWeek, weekUrl, type FullDish } from "@/lib/menu-parse";
import type { Meal } from "@/features/plate-scan/names";

export type MenuDay = {
  hall: string; // hall slug
  menuTypeSlug: string;
  meal: Meal;
  date: string;
  dishes: FullDish[];
};

/** Halls with meal tabs (not Levering's kitchens). */
export const mealMenus = halls.flatMap((hall) =>
  hall.menus.flatMap((menu) =>
    menu.meal ? [{ hall: hall.slug, schoolSlug: hall.schoolSlug, menuTypeSlug: menu.menuTypeSlug, meal: menu.meal }] : [],
  ),
);

/** Find a meal menu by hall slug and either a meal ("lunch") or a menu type slug. */
export function findMenu(hall: string, mealOrSlug: string) {
  return mealMenus.find((m) => m.hall === hall && (m.meal === mealOrSlug || m.menuTypeSlug === mealOrSlug));
}

/** Every day of one menu's week (the week containing `date`). */
export async function fetchWeek(menu: (typeof mealMenus)[number], date: string): Promise<MenuDay[]> {
  const res = await fetch(weekUrl(menu.schoolSlug, menu.menuTypeSlug, weekStart(date)));
  if (!res.ok) throw new Error(`Nutrislice returned ${res.status} for ${menu.menuTypeSlug}`);
  const days = parseWeek(await res.json());
  return Object.entries(days).map(([day, dishes]) => ({
    hall: menu.hall,
    menuTypeSlug: menu.menuTypeSlug,
    meal: menu.meal,
    date: day,
    dishes,
  }));
}

/** This week and next for every meal menu. A failed menu-week is logged and skipped. */
export async function fetchAllMenus(today = todayISO()) {
  const weeks = [today, addDays(weekStart(today), 7)];
  const results = await Promise.all(
    mealMenus.flatMap((menu) =>
      weeks.map((date) =>
        fetchWeek(menu, date).catch((error: Error) => {
          console.warn(`skipped ${menu.menuTypeSlug} week of ${weekStart(date)}: ${error.message}`);
          return [];
        }),
      ),
    ),
  );
  return results.flat();
}
