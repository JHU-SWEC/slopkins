// Read cached daily snapshots, with cached live Nutrislice weeks as fallback.
// Server-only: Nutrislice doesn't allow browser requests (no CORS).
import "server-only";
import { cacheLife } from "next/cache";
import { currentMeal, todayISO, weekStart } from "@/lib/dates";
import { getHall, type Hall, type HallMenu } from "@/lib/halls";
import { parseWeek, weekUrl, type DishDetails, type FullDish, type MenuDish, type NutrisliceWeek } from "@/lib/menu-parse";
import { parseSquareProducts, squareProductsUrl, type SquareProductsPage } from "@/lib/square-menu";
import { ambiguousIds, isSnapshotTabs, makeSnapshotTab, MENU_PAYLOAD_VERSION, readMenuWeek, staplesOf } from "@/lib/menu-snapshot";
import { createAdminClient } from "@/lib/supabase/admin";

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
  ambiguousFoodIds?: number[];
};

/**
 * Every tab on the hall's menu page, with the dishes for a YYYY-MM-DD date.
 * Dishes include their label details; use listMenus for what the browser gets.
 */
export async function getMenus(hall: Hall, date: string): Promise<MenuTab<FullDish>[]> {
  if (hall.source === "square") return getSquareMenus(hall);
  if (process.env.MENU_SNAPSHOTS_ENABLED !== "1") return getLiveMenus(hall, date, false);

  const snapshot = await getSnapshot(hall.slug, date, MENU_PAYLOAD_VERSION).catch((error: Error) => {
    console.warn("[menus] snapshot unavailable", hall.slug, date, error.message);
    return null;
  });
  if (!snapshot) return getLiveMenus(hall, date);
  if (date !== todayISO() || Date.now() - snapshot.fetchedAt < 24 * 60 * 60_000) return snapshot.tabs;
  return getLiveMenus(hall, date).catch((error: Error) => {
    console.warn("[menus] retaining stale snapshot", hall.slug, date, error.message);
    return snapshot.tabs;
  });
}

async function getSnapshot(hallSlug: Hall["slug"], date: string, version: number) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createAdminClient()
    .from("menu_snapshots")
    .select("tabs, fetched_at")
    .eq("hall_slug", hallSlug)
    .eq("service_date", date)
    .eq("payload_version", version)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const hall = getHall(hallSlug);
  if (!data || !hall || !isSnapshotTabs(data.tabs, hall.menus)) throw new Error("No compatible daily menu");
  const fetchedAt = Date.parse(data.fetched_at);
  if (!Number.isFinite(fetchedAt)) throw new Error("Invalid snapshot timestamp");
  if (date === todayISO() && Date.now() - fetchedAt > 6 * 60 * 60_000) {
    console.warn("[menus] snapshot older than six hours", hallSlug, date, data.fetched_at);
  }
  return { tabs: data.tabs, fetchedAt };
}

async function getLiveMenus(hall: Hall, date: string, requireValid = true): Promise<MenuTab<FullDish>[]> {
  return (await getLiveMenuObservations(hall, date, requireValid)).tabs;
}

async function getLiveMenuObservations(hall: Hall, date: string, requireValid: boolean, fresh = false) {
  const readWeek = fresh ? fetchWeek : getWeek;
  const weeks = await Promise.all(hall.menus.map((menu) => readWeek(hall.schoolSlug, menu.menuTypeSlug, weekStart(date))));
  const conflicts = ambiguousIds(weeks.flatMap((week) => week.observations?.[date] ?? []));
  const tabs = hall.menus.map((menu, index) => {
    const week = weeks[index];
    if (week.observations && Object.hasOwn(week.observations, date)) {
      return { ...makeSnapshotTab(menu, { dishes: week.dishes, observations: week.observations }, date), ambiguousFoodIds: conflicts };
    }
    if (requireValid) throw new Error(`Missing valid ${menu.menuTypeSlug} for ${date}`);
    const dishes = week.dishes[date] ?? [];
    return { label: menu.label, meal: menu.meal, menuTypeSlug: menu.menuTypeSlug, dishes, staples: staplesOf(week.dishes, dishes) };
  });
  return { tabs, fetchedAt: Math.min(...weeks.map((week) => week.fetchedAt ?? NaN)) };
}

/** Strict observations for a notification visit whose Baltimore date is pinned by the caller. */
export async function getNotificationMenu(hall: Hall, date: string, asOf: number) {
  if (hall.source === "square") {
    const tabs = await getSquareMenus(hall);
    return { tabs, complete: date === todayISO() };
  }
  const fresh = (observation: { fetchedAt: number }) =>
    Number.isFinite(observation.fetchedAt) && asOf - observation.fetchedAt < 24 * 60 * 60_000;
  const snapshot = process.env.MENU_SNAPSHOTS_ENABLED === "1"
    ? await getSnapshot(hall.slug, date, MENU_PAYLOAD_VERSION).catch(() => null)
    : null;
  if (snapshot && fresh(snapshot)) return { tabs: snapshot.tabs, complete: true };
  const cached = await getLiveMenuObservations(hall, date, true).catch(() => null);
  if (cached && fresh(cached)) return { tabs: cached.tabs, complete: true };
  const live = await getLiveMenuObservations(hall, date, true, true).catch(() => null);
  if (live && fresh(live)) return { tabs: live.tabs, complete: true };
  return { tabs: snapshot?.tabs ?? cached?.tabs ?? [], complete: false };
}

/**
 * The BLC cafe's tabs. Its Square store has one fixed menu, the same on
 * every date, so there are no snapshots and no staples ("Always here" would be
 * everything). Cached like a Nutrislice week, in case the cafe edits it.
 */
async function getSquareMenus(hall: Hall): Promise<MenuTab<FullDish>[]> {
  const dishes = await getSquareDishes();
  return hall.menus.map((menu) => ({
    label: menu.label,
    meal: menu.meal,
    menuTypeSlug: menu.menuTypeSlug,
    dishes: dishes[menu.menuTypeSlug] ?? [],
    staples: [],
  }));
}

async function getSquareDishes() {
  "use cache";
  cacheLife("hours");
  const pages: SquareProductsPage[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(squareProductsUrl(page), { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Square returned ${res.status} for the BLC menu`);
    const json = (await res.json()) as SquareProductsPage;
    pages.push(json);
    if (page >= (json.meta?.pagination?.total_pages ?? 1)) break;
  }
  // A plain object: cached values are serialized.
  return Object.fromEntries(parseSquareProducts(pages));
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
) {
  "use cache";
  // Refreshed in the background after an hour, in case the hall edits it.
  cacheLife("hours");
  return fetchWeek(schoolSlug, menuTypeSlug, sunday);
}

async function fetchWeek(schoolSlug: string, menuTypeSlug: string, sunday: string) {
  const res = await fetch(weekUrl(schoolSlug, menuTypeSlug, sunday), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Nutrislice returned ${res.status} for ${menuTypeSlug}`);
  const raw: unknown = await res.json();
  const fetchedAt = Date.now();
  try {
    return { ...readMenuWeek(raw, sunday, []), fetchedAt };
  } catch {
    // Retain the pre-import reader for rollback. Strict fallback rejects this result.
    return { dishes: parseWeek(raw as NutrisliceWeek), observations: null, fetchedAt };
  }
}
