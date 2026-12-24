// Fetches FFC and Nolan's meal menus from Nutrislice for the plate-scan
// scripts, parsed exactly like the app (lib/menu-parse.ts).
import { addDays, todayISO, weekStart } from "@slopkins/core/dates";
import { halls } from "@slopkins/core/halls";
import { parseWeek, weekUrl } from "@/lib/menu-parse";
import type { FullDish, MenuDish } from "@slopkins/core/menu-types";
import type { Meal } from "@/features/plate-scan/names";
import { isExtendedScanHall } from "@/features/plate-scan/flag";

export type CaptureDish = Pick<MenuDish, "id" | "name" | "station" | "isMain">;
export type ScanCapture = {
  id: string;
  hall: "blc" | "levering" | "stuce";
  menuTypeSlug: string;
  date: string;
  fetchedAt?: number;
  model: string;
  promptVersion: number;
  dishes: CaptureDish[];
  ambiguousFoodIds: number[];
  availability: [number, string][] | null;
};

export function isCaptureId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function matchesScanCapture(value: ScanCapture, id: string) {
  return id === value.id && isExtendedScanHall(value.hall) &&
    halls.some((hall) => hall.slug === value.hall && hall.menus.some((tab) => tab.menuTypeSlug === value.menuTypeSlug)) &&
    typeof value.date === "string" && Array.isArray(value.dishes) && Array.isArray(value.ambiguousFoodIds) &&
    (value.availability === null || (Array.isArray(value.availability) &&
      value.availability.every(([id, name]) => value.dishes.some((dish) => dish.id === id && dish.name === name))));
}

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
