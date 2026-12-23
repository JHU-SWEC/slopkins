// Read cached daily snapshots, with cached live Nutrislice weeks as fallback.
// Server-only: Nutrislice doesn't allow browser requests (no CORS).
import "server-only";
import { cacheLife } from "next/cache";
import { todayISO, weekStart } from "@/lib/dates";
import { getHall, type Hall } from "@/lib/halls";
import { parseWeek, weekUrl, type DishDetails, type FullDish, type NutrisliceWeek } from "@/lib/menu-parse";
import { stuceDishes } from "@/lib/stuce-menu";
import { fetchSquareCatalog } from "@/lib/square-catalog";
import { ambiguousIds, isSnapshotTabs, makeSnapshotTab, MENU_PAYLOAD_VERSION, readMenuWeek, staplesOf } from "@/lib/menu-snapshot";
import type { MenuTab } from "@slopkins/core/menu-types";
import { createAdminClient } from "@/lib/supabase/admin";

export type { DishDetails, FullDish, MenuDish, MenuTab, Nutrition } from "@slopkins/core/menu-types";

export function freshLeveringMenu(tabs: readonly MenuTab[], asOf = Date.now()) {
  return tabs.length > 0 && tabs.every((tab) =>
    tab.ambiguityScope === "hall-date" && tab.fetchedAt !== undefined &&
    Number.isFinite(tab.fetchedAt) && asOf - tab.fetchedAt < 24 * 60 * 60_000);
}

export async function getFreshLeveringMenus(hall: Hall, date: string, loaded: MenuTab<FullDish>[]): Promise<MenuTab<FullDish>[] | null> {
  if (freshLeveringMenu(loaded, Date.now())) return loaded;
  const live = await getLiveMenuObservations(hall, date, true, true).catch(() => null);
  return live && freshLeveringMenu(live.tabs, Date.now()) ? live.tabs : null;
}

/**
 * Every tab on the hall's menu page, with the dishes for a YYYY-MM-DD date.
 * Dishes include their label details; use listMenus for what the browser gets.
 */
export async function getMenus(hall: Hall, date: string): Promise<MenuTab<FullDish>[]> {
  if (hall.source === "square") return getSquareMenus(hall);
  if (hall.source === "transact") return getStuceMenus(hall);
  if (process.env.MENU_SNAPSHOTS_ENABLED !== "1") return getLiveMenus(hall, date, false);

  const isToday = date === todayISO();
  const snapshot = await getSnapshot(hall.slug, date, MENU_PAYLOAD_VERSION, isToday).catch((error: Error) => {
    console.warn("[menus] snapshot unavailable", hall.slug, date, error.message);
    return null;
  });
  if (!snapshot) return getLiveMenus(hall, date);
  if (!isToday || Date.now() - snapshot.fetchedAt < 24 * 60 * 60_000) return snapshot.tabs;
  return getLiveMenus(hall, date).catch((error: Error) => {
    console.warn("[menus] retaining stale snapshot", hall.slug, date, error.message);
    return snapshot.tabs;
  });
}

async function getSnapshot(hallSlug: Hall["slug"], date: string, version: number, isToday: boolean) {
  "use cache";
  // Today's menu can change at service. Bound how long a new request can
  // receive an older snapshot after the sync job publishes a correction.
  cacheLife(isToday ? { stale: 30, revalidate: 30, expire: 120 } : { stale: 300, revalidate: 300, expire: 3600 });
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
  if (isToday && Date.now() - fetchedAt > 6 * 60 * 60_000) {
    console.warn("[menus] snapshot older than six hours", hallSlug, date, data.fetched_at);
  }
  return { tabs: data.tabs.map((tab) => ({ ...tab, fetchedAt })), fetchedAt };
}

async function getLiveMenus(hall: Hall, date: string, requireValid = true): Promise<MenuTab<FullDish>[]> {
  return (await getLiveMenuObservations(hall, date, requireValid)).tabs;
}

async function getLiveMenuObservations(hall: Hall, date: string, requireValid: boolean, fresh = false) {
  const sunday = weekStart(date);
  const isToday = date === todayISO();
  const weeks = await Promise.all(hall.menus.map(({ menuTypeSlug }) => fresh
    ? fetchWeek(hall.schoolSlug, menuTypeSlug, sunday)
    : getWeek(hall.schoolSlug, menuTypeSlug, sunday, isToday)));
  const conflicts = ambiguousIds(weeks.flatMap((week) => week.observations?.[date] ?? []));
  const fetchedAt = Math.min(...weeks.map((week) => week.fetchedAt ?? NaN));
  const complete = weeks.every((week) => week.observations && Object.hasOwn(week.observations, date));
  const tabs = hall.menus.map((menu, index) => {
    const week = weeks[index];
    if (week.observations && Object.hasOwn(week.observations, date)) {
      return { ...makeSnapshotTab(menu, { dishes: week.dishes, observations: week.observations }, date),
        ambiguousFoodIds: conflicts, ...(complete ? { ambiguityScope: "hall-date" as const, fetchedAt } : {}) };
    }
    if (requireValid) throw new Error(`Missing valid ${menu.menuTypeSlug} for ${date}`);
    const dishes = week.dishes[date] ?? [];
    return { label: menu.label, meal: menu.meal, menuTypeSlug: menu.menuTypeSlug, dishes, staples: staplesOf(week.dishes, dishes) };
  });
  return { tabs, fetchedAt };
}

/** Strict observations for a notification visit whose Baltimore date is pinned by the caller. */
export async function getNotificationMenu(hall: Hall, date: string, asOf: number) {
  if (hall.source !== "nutrislice") {
    const tabs = await getMenus(hall, date);
    return { tabs, complete: date === todayISO() };
  }
  const fresh = (observation: { fetchedAt: number }) =>
    Number.isFinite(observation.fetchedAt) && asOf - observation.fetchedAt < 24 * 60 * 60_000;
  const snapshot = process.env.MENU_SNAPSHOTS_ENABLED === "1"
    ? await getSnapshot(hall.slug, date, MENU_PAYLOAD_VERSION, date === todayISO()).catch(() => null)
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
  const { dishes, fetchedAt } = await getSquareDishes();
  const conflicts = ambiguousIds(Object.values(dishes).flatMap((rows) => rows.map(({ id, name }) => ({ foodId: id, name }))));
  return hall.menus.map((menu) => ({
    label: menu.label,
    meal: menu.meal,
    menuTypeSlug: menu.menuTypeSlug,
    dishes: dishes[menu.menuTypeSlug] ?? [],
    staples: [],
    ambiguousFoodIds: conflicts,
    fetchedAt,
  }));
}

/** The student center's stalls: fixed menus kept in code, the same every day. */
function getStuceMenus(hall: Hall): MenuTab<FullDish>[] {
  const tabs = hall.menus.map((menu) => ({
    label: menu.label,
    meal: menu.meal,
    menuTypeSlug: menu.menuTypeSlug,
    dishes: stuceDishes(menu.menuTypeSlug),
    staples: [],
  }));
  const conflicts = ambiguousIds(tabs.flatMap((tab) => tab.dishes.map(({ id, name }) => ({ foodId: id, name }))));
  return tabs.map((tab) => ({ ...tab, ambiguousFoodIds: conflicts }));
}

async function getSquareDishes() {
  "use cache";
  cacheLife("hours");
  const { fetchedAt, dishes } = await fetchSquareCatalog();
  return { fetchedAt: Date.parse(fetchedAt), dishes: Object.fromEntries(dishes) };
}

/**
 * Every day's dishes for one menu, Sunday to Saturday, keyed by YYYY-MM-DD.
 * Nutrislice only serves whole weeks (about 5 MB, 1-1.5 s per menu), so the
 * week is cached by its Sunday: every day and every visitor that week share
 * one fetch. Only the parsed dishes are kept, not the raw response.
 * Failed fetches throw, and errors aren't cached, so the next visit retries.
 */
/** The menu for the browser's list: each dish without its label details. */
export function listMenus(tabs: MenuTab<FullDish>[]): MenuTab[] {
  return tabs.map((tab) => ({
    ...tab,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- pulled out to drop it
    dishes: tab.dishes.map(({ ingredients, ingredientsLabel, ...dish }) => dish),
  }));
}

/** The menu for signed-out visitors: names, stations and tags only; the macros never reach them. */
export function withoutMacros(tabs: MenuTab[]): MenuTab[] {
  return tabs.map((tab) => ({
    ...tab,
    dishes: tab.dishes.map((dish) => ({
      ...dish,
      calories: null,
      nutrition: Object.fromEntries(Object.keys(dish.nutrition).map((key) => [key, null])) as MenuTab["dishes"][number]["nutrition"],
      servingSize: null,
      servingGrams: null,
    })),
  }));
}

/** One dish's label details for a day at a hall, or null if it isn't on that day's menu. */
export async function getDishDetails(hall: Hall, date: string, foodId: number): Promise<DishDetails | null> {
  for (const tab of await getMenus(hall, date)) {
    const dish = tab.dishes.find((d) => d.id === foodId);
    if (dish) return { ingredients: dish.ingredients, ingredientsLabel: dish.ingredientsLabel };
  }
  return null;
}

async function getWeek(
  schoolSlug: string,
  menuTypeSlug: string,
  sunday: string,
  isToday: boolean,
) {
  "use cache";
  // Use a shorter window when today's snapshot is missing or disabled.
  if (isToday) cacheLife({ stale: 30, revalidate: 120, expire: 300 });
  else cacheLife("hours");
  return fetchWeek(schoolSlug, menuTypeSlug, sunday);
}

async function fetchWeek(schoolSlug: string, menuTypeSlug: string, sunday: string) {
  const res = await fetch(weekUrl(schoolSlug, menuTypeSlug, sunday), {
    headers: { "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(15_000),
  });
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
