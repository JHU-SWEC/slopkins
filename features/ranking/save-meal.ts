import "server-only";
// Saving a meal or a dish from a menu. The website's Server Actions
// (actions.ts) and the app's /api/v1 routes both call these, so the rules are
// the same on each. Callers check who's signed in.
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { isFoodId, type FullDish, type MenuTab } from "@slopkins/core/menu-types";
import { DISH_LISTS, removeFromList, type DishList } from "@slopkins/core/ranking/dish-lists";
import { blockedTextMessage, isBlockedText } from "@slopkins/core/safety/text-filter";
import { fail, isLoginRefused, type Failure } from "@/lib/api";
import { canLogOn, pickMenuDate, todayISO } from "@slopkins/core/dates";
import { getHall } from "@slopkins/core/halls";
import { getFreshLeveringMenus, getMenus } from "@/lib/menus";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeName } from "@/features/plate-scan/names";
import { isExtendedScanHall } from "@/features/plate-scan/flag";
import type { MealDishSources, MealScanAttribution } from "./draft";
import { SENTIMENT_ORDER } from "@slopkins/core/ranking/insertion";
import { MEAL_PHOTO_PATH } from "@slopkins/core/ranking/photo";
import { getRankedPlates } from "@slopkins/core/ranking/queries";
import { firstChars, isStorableText } from "@slopkins/core/text";
import type { RankedPlate, Sentiment } from "@slopkins/core/ranking/types";

/** Who's asking, with a client that acts as them. */
export type Caller = { supabase: SupabaseClient; userId: string };

const MAX_DISHES = 50;
const MAX_CAPTION = 500;
const MAX_TITLE = 80;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Distinct, well-formed profile ids, the first 10; undefined if none. */
function tagIds(ids: unknown): string[] | undefined {
  if (!Array.isArray(ids)) return undefined;
  const valid = [...new Set(ids.filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, 10);
  return valid.length ? valid : undefined;
}

type Hall = NonNullable<ReturnType<typeof getHall>>;

/**
 * Finds the dishes on a hall's menu for `date` (Nutrislice, fetched here), then
 * makes sure each has a `dishes` row and a `menu_items` row for that day.
 * Returns Nutrislice food id -> dishes.id, and the hall's id.
 */
async function recordDishes(
  hall: Hall,
  menuTypeSlug: string,
  date: string,
  foodIds: number[],
  sources?: MealDishSources,
): Promise<{ dishIds: Map<number, number>; hallId: number; exactMenu: FullDish[]; verifiedSources: MealDishSources;
  tabs: MenuTab<FullDish>[]; exactSources: Set<number> } | Failure> {
  let tabs;
  try {
    tabs = await getMenus(hall, date);
  } catch {
    return fail("menu_unavailable", "Couldn't reach the dining hall menu. Try again in a bit.");
  }

  // Look in the tab the dish came from first. Levering kitchens share one
  // meal, so their dishes can come from any of the hall's tabs.
  const ordered = [
    ...tabs.filter((tab) => tab.menuTypeSlug === menuTypeSlug),
    ...tabs.filter((tab) => tab.menuTypeSlug !== menuTypeSlug),
  ];
  const picked: { menuTypeSlug: string; dish: FullDish }[] = [];
  const exactSources = new Set<number>();
  for (const foodId of foodIds) {
    const source = sources?.[foodId];
    const requestedTab = source && isExtendedScanHall(hall.slug)
      ? ordered.find((t) => t.menuTypeSlug === source.tab) : undefined;
    const exact = requestedTab?.dishes.find((row) => row.id === foodId && row.name === source?.name && row.station === source?.station);
    if (exact) exactSources.add(foodId);
    const tab = exact ? requestedTab : ordered.find((t) => t.dishes.some((dish) => dish.id === foodId));
    const dish = exact ?? tab?.dishes.find((d) => d.id === foodId);
    if (!tab || !dish) return fail("not_on_menu", "Some of those dishes aren't on the menu anymore.");
    picked.push({ menuTypeSlug: tab.menuTypeSlug, dish });
  }

  const verifiedSources: MealDishSources = {};
  for (const foodId of foodIds) {
    const source = sources?.[foodId];
    if (!source || typeof source.station !== "string" || typeof source.tab !== "string") continue;
    if (source.tab !== menuTypeSlug && !hall.menus.every(({ meal }) => meal === null)) continue;
    const sourceTab = tabs.find((tab) => tab.menuTypeSlug === source.tab);
    if (sourceTab?.dishes.some((dish) => dish.id === foodId && dish.station === source.station)) {
      verifiedSources[foodId] = { tab: source.tab, station: source.station };
    }
  }
  // Each student center item is on one stall's menu only, so its stall is
  // known even when the browser didn't say: posts name the stall ("Mo's Place, Student Center").
  if (hall.source === "transact") {
    for (const { menuTypeSlug, dish } of picked) verifiedSources[dish.id] ??= { tab: menuTypeSlug, station: dish.station };
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[ranking] SUPABASE_SECRET_KEY is missing, so dishes can't be saved.");
    return fail("not_set_up", "Saving dishes isn't set up on this server yet.");
  }

  // The hall's menus and the dish rows don't depend on each other, so both
  // go out at once (each round trip to Supabase adds up).
  const [{ data: menus }, inserted] = await Promise.all([
    admin
      .from("nutrislice_menus")
      .select("id, menu_type_slug, dining_hall_id")
      .eq("school_slug", hall.schoolSlug)
      .in("menu_type_slug", [...new Set(picked.map((p) => p.menuTypeSlug))]),
    // New dishes get rankable from isMain. Existing rows are left alone, so an
    // admin's fix to rankable sticks.
    admin.from("dishes").upsert(
      picked.map(({ dish }) => ({
        nutrislice_food_id: dish.id,
        name: dish.name,
        calories: dish.nutrition.calories,
        protein_g: dish.nutrition.protein,
        carbs_g: dish.nutrition.carbs,
        fat_g: dish.nutrition.fat,
        serving_size: dish.servingSize,
        dietary_tags: dish.tags,
        rankable: dish.isMain,
      })),
      { onConflict: "nutrislice_food_id", ignoreDuplicates: true },
    ),
  ]);
  const menuIds = new Map((menus ?? []).map((m) => [m.menu_type_slug, m]));
  const hallId = menus?.[0]?.dining_hall_id;
  if (!hallId || picked.some((p) => !menuIds.has(p.menuTypeSlug))) {
    return fail("not_set_up", "This dining hall isn't set up in the database yet.");
  }

  const { data: dishRows } = await admin
    .from("dishes")
    .select("id, nutrislice_food_id")
    .in("nutrislice_food_id", foodIds);
  const dishIds = new Map((dishRows ?? []).map((d) => [d.nutrislice_food_id, d.id]));
  if (inserted.error || dishIds.size !== foodIds.length) {
    console.error("[ranking] saving dishes failed", inserted.error);
    return fail("failed", "Couldn't save that. Please try again.");
  }

  // Where and when each dish was served. Nothing below needs it, so it runs
  // after the response instead of making the person wait.
  after(async () => {
    const served = await admin.from("menu_items").upsert(
      picked.map(({ menuTypeSlug: slug, dish }) => ({
        nutrislice_menu_id: menuIds.get(slug)!.id,
        dish_id: dishIds.get(dish.id)!,
        served_on: date,
        station: dish.station,
      })),
      { onConflict: "nutrislice_menu_id,dish_id,served_on", ignoreDuplicates: true },
    );
    if (served.error) console.warn("[ranking] saving menu items failed", served.error);
  });

  return { dishIds, hallId, verifiedSources, tabs, exactSources,
    exactMenu: tabs.find((tab) => tab.menuTypeSlug === menuTypeSlug)?.dishes ?? [] };
}

/**
 * Where a plate goes in its group: a 0-based index (the website), or the two
 * plates it goes between, null at either end (the app).
 */
type PlatePlace = { position: number } | { above: number | null; below: number | null };

export type SaveMealInput = {
  hallSlug: string;
  /** The menu tab the meal was picked from; sets breakfast / lunch / dinner. */
  menuTypeSlug: string;
  foodIds: number[];
  dishSources?: MealDishSources;
  /** The day the meal was eaten (YYYY-MM-DD): today or an earlier day on the menu (canLogOn). Missing means today. */
  serviceDate?: string;
  /** Optional photo, already uploaded to the meal-photos bucket. */
  photoPath?: string | null;
  scan?: MealScanAttribution;
  /** Optional caption for the post. */
  caption?: string | null;
  /** Optional title that replaces the generated dish title on the post. */
  customTitle?: string | null;
  /** Profile ids of friends you ate with (log_meal keeps real ones, up to 10). */
  tagged?: string[];
  sentiment: Sentiment;
  place: PlatePlace;
  /** Made once per draft by the app, so sending it twice saves one meal. */
  clientId?: string;
};

const isPlateId = (value: unknown) => value === null || (Number.isSafeInteger(value) && (value as number) > 0);

function validPlace(place: PlatePlace) {
  if ("position" in place) return Number.isInteger(place.position) && place.position >= 0;
  return isPlateId(place.above) && isPlateId(place.below);
}

/** The plates on either side of a position in one of your groups, or null if the group is shorter. */
async function neighborsAt({ supabase, userId }: Caller, sentiment: Sentiment, position: number) {
  const { data } = await supabase
    .from("plate_rankings")
    .select("meal_id, meals!inner(id)")
    .eq("user_id", userId)
    .eq("sentiment", sentiment)
    .is("meals.deleted_at", null)
    .order("score", { ascending: false })
    .range(Math.max(position - 1, 0), position);
  if (!data) return null;
  const ids = data.map((row) => row.meal_id as number);
  if (position === 0) return { above: null, below: ids[0] ?? null };
  return ids.length ? { above: ids[0], below: ids[1] ?? null } : null;
}

/**
 * Saves a meal and its ranking together, once ranking is done, so a plate is
 * never posted unranked. Leaving mid-ranking saves nothing.
 * Clients only send Nutrislice food ids: dish names and nutrition come from
 * the menu here on the server, so nobody can invent a dish.
 * Returns the new meal's id and your updated list.
 */
export async function logAndRankMeal(
  caller: Caller,
  input: SaveMealInput,
): Promise<{ mealId: number; list: RankedPlate[] } | Failure> {
  const { supabase, userId } = caller;
  const hall = getHall(input.hallSlug);
  const current = hall?.menus.find((menu) => menu.menuTypeSlug === input.menuTypeSlug);
  if (!hall || !current) return fail("not_found", "That menu couldn't be found.");

  const foodIds = [...new Set(input.foodIds)].filter(isFoodId);
  if (foodIds.length === 0) return fail("bad_request", "Pick at least one dish.");
  if (foodIds.length > MAX_DISHES) return fail("bad_request", `A meal can have up to ${MAX_DISHES} dishes.`);

  const photoPath = input.photoPath || null;
  if (![input.caption, input.customTitle].every((text) => typeof text !== "string" || isStorableText(text))) {
    return fail("bad_request", "Your caption or title has a character that can't be saved. Remove it and try again.");
  }
  const customTitle = firstChars(input.customTitle?.trim() ?? "", MAX_TITLE) || null;
  const caption = firstChars(input.caption?.trim() ?? "", MAX_CAPTION) || null;
  if (photoPath && (!MEAL_PHOTO_PATH.test(photoPath) || !photoPath.startsWith(`${userId}/`))) {
    return fail("bad_request", "That photo couldn't be used. Try adding it again.");
  }

  if (
    !SENTIMENT_ORDER.includes(input.sentiment) ||
    !validPlace(input.place) ||
    (input.clientId !== undefined && !UUID.test(input.clientId))
  ) {
    return fail("bad_request", "Couldn't save that ranking.");
  }

  // Meals are logged on the day they were eaten, the day of the menu they were
  // picked from: not the clock, so a dinner ranked after midnight still counts
  // (and checks against) the day it was served.
  const date = input.serviceDate ?? todayISO();
  const recorded = canLogOn(date)
    ? await recordDishes(hall, current.menuTypeSlug, date, foodIds, input.dishSources)
    : fail("bad_request", "That day is too far back to log. Pick a day from last week or this week.");
  // A retry can fail here when the first try worked: the week has turned, or
  // the menu is down. Answer with what the first try saved.
  if ("error" in recorded) return (await savedBefore(caller, input.clientId)) ?? recorded;
  const { dishIds, hallId } = recorded;

  // The meal and its place are saved in one transaction, as the user, so RLS
  // applies and a meal can't be left behind unranked.
  const save = async (): Promise<{ mealId: number } | Failure> => {
    const place = "position" in input.place ? await neighborsAt(caller, input.sentiment, input.place.position) : input.place;
    if (!place) return fail("list_changed", "Your list changed. Please try again.");
    const { data, error } = await supabase.rpc("log_and_rank_meal", {
      p_dining_hall_id: hallId,
      p_meal: current.meal,
      p_dish_ids: foodIds.map((id) => dishIds.get(id)!),
      p_sentiment: input.sentiment,
      p_above: place.above ?? undefined,
      p_below: place.below ?? undefined,
      p_photo_path: photoPath ?? undefined,
      p_caption: caption ?? undefined,
      p_custom_title: customTitle ?? undefined,
      p_eaten_on: date,
      p_tagged: tagIds(input.tagged),
      p_client_id: input.clientId,
    });
    if (!error && typeof data === "number") return { mealId: data };
    if (isBlockedText(error)) return fail("blocked_text", blockedTextMessage("Your caption or title"));
    if (error?.code === "SK002") return fail("list_changed", "Your list changed. Please try again.");
    if (error?.code === "SK003") return fail("too_many", "That's a lot of meals for one day. Try again tomorrow.");
    if (error?.code === "23505" && input.clientId) return fail("already_saved", "You already saved this meal.");
    if (isLoginRefused(error)) return fail("unauthorized", "Log in again.");
    console.error("[ranking] log_and_rank_meal failed", error?.code, error?.message);
    return fail("failed", "Couldn't save your meal. Please try again.");
  };
  let saved = await save();
  // The website only knows a position, so if a plate moved between looking up
  // its neighbors and saving, look again.
  if ("code" in saved && saved.code === "list_changed" && "position" in input.place) saved = await save();
  if ("error" in saved) return saved;
  const { mealId } = saved;

  // With the secret key, so only stations checked against the real menu get
  // in. Written again on a retry, in case the first try stopped before this.
  const titleSources = Object.fromEntries(foodIds.flatMap((id) => {
    const source = recorded.verifiedSources[id];
    return source ? [[dishIds.get(id)!, source]] : [];
  }));
  if (Object.keys(titleSources).length) {
    const { error: titleError } = await createAdminClient()
      .from("meals")
      .update({ plate_title_sources: titleSources })
      .eq("id", mealId)
      .eq("user_id", userId)
      .eq("eaten_on", date)
      .is("deleted_at", null);
    if (titleError) console.warn("[ranking] couldn't save plate title context", titleError.message);
  }

  const scan = input.scan;
  if (scan?.date === date && scan.scope?.hall === hall.slug &&
      isExtendedScanHall(hall.slug) && UUID.test(scan.id)) {
    const scope = scan.scope;
    after(async () => {
      const loaded = hall.slug === "levering" ? await getFreshLeveringMenus(hall, date, recorded.tabs) : recorded.tabs;
      const tab = loaded?.find((menu) => menu.menuTypeSlug === scope.tab);
      const skip = (outcome: string) => console.info("[plate-scan] attribution", { hall: hall.slug, tab: tab?.menuTypeSlug, outcome });
      if (!tab) return skip("unverified_menu");
      const conflicts = new Set(tab.ambiguousFoodIds);
      const items = Object.fromEntries(foodIds.flatMap((id) => {
        const seen = scope.items?.[id];
        const source = input.dishSources?.[id];
        const verified = seen && source?.tab === scope.tab && source.name === seen.name && source.station === seen.station &&
          recorded.exactSources.has(id) && !conflicts.has(id) &&
          tab.dishes.find((dish) => dish.id === id && dish.name === seen.name && dish.station === seen.station);
        return verified ? [[id, { exactName: verified.name, name: normalizeName(verified.name), station: verified.station }]] : [];
      }));
      if (Object.keys(items).length !== foodIds.length) return skip("items_mismatch");
      const { data, error } = await createAdminClient().rpc("link_plate_scan_meal_v2", {
        p_scan: scan.id, p_meal_id: mealId, p_user: userId, p_menu: tab.menuTypeSlug, p_date: date, p_items: items,
      });
      skip(error ? "write_failed" : data);
    });
  } else if (scan?.date === date && current.meal && /^[0-9a-f-]{36}$/i.test(scan.id)) {
    const verifiedItems = Object.fromEntries(foodIds.flatMap((id) => {
      const sameFood = recorded.exactMenu.filter((dish) => dish.id === id);
      const selected = sameFood.find((dish) => dish.station === scan.stations?.[id]);
      const stations = new Set(sameFood.map((dish) => dish.station));
      const verified = selected ?? (stations.size === 1 ? sameFood[0] : undefined);
      const name = (verified ?? sameFood[0])?.name;
      return name ? [[id, { name: normalizeName(name), station: verified?.station ?? null }]] : [];
    }));
    after(async () => {
      const { error: linkError } = await createAdminClient().rpc("link_plate_scan_meal", {
        p_scan: scan.id, p_meal_id: mealId, p_user: userId,
        p_menu: current.menuTypeSlug, p_date: date, p_items: verifiedItems,
      });
      if (linkError) console.warn("[ranking] couldn't link scan", linkError.message);
    });
  }

  forgetWantToTry(caller, foodIds.map((id) => dishIds.get(id)!));

  return { mealId, list: await getRankedPlates(supabase, userId) };
}

/**
 * The meal a draft's client id already saved, with your list, or
 * already_saved if its post has since been deleted. Null if there's none, or
 * the lookup failed.
 */
async function savedBefore(caller: Caller, clientId: string | undefined): Promise<{ mealId: number; list: RankedPlate[] } | Failure | null> {
  if (!clientId) return null;
  const { data, error } = await caller.supabase.rpc("my_meal_by_client_id", { p_client_id: clientId });
  const meal = (data as { meal_id: number; deleted: boolean }[] | null)?.[0];
  if (error || !meal) return null;
  if (meal.deleted) return fail("already_saved", "You already saved this meal.");
  return { mealId: meal.meal_id, list: await getRankedPlates(caller.supabase, caller.userId) };
}

/**
 * You've tried these dishes now, so they come off Want to try. Not shown on
 * the result screen, so it runs after the response.
 */
function forgetWantToTry({ supabase, userId }: Caller, dishIds: number[]) {
  after(async () => {
    await supabase.from("dish_alerts").delete().eq("user_id", userId).in("dish_id", dishIds);
  });
}

export function isDishList(value: unknown): value is DishList {
  return typeof value === "string" && Object.hasOwn(DISH_LISTS, value);
}

export type SaveDishInput = {
  hallSlug: string;
  menuTypeSlug: string;
  /** The menu's day, YYYY-MM-DD; anything outside the browsable week means today. */
  date?: string;
  foodId: number;
};

/**
 * Adds a dish on a hall's menu to one of your lists. Works on future days
 * too, so you can save something you see coming up.
 */
export async function saveDish(
  { supabase, userId }: Caller,
  list: DishList,
  input: SaveDishInput,
): Promise<{ dishId: number } | Failure> {
  const hall = getHall(input.hallSlug);
  const menu = hall?.menus.find((m) => m.menuTypeSlug === input.menuTypeSlug);
  if (!hall || !menu || !isFoodId(input.foodId)) return fail("not_found", "That dish couldn't be found.");

  const recorded = await recordDishes(hall, menu.menuTypeSlug, pickMenuDate(input.date), [input.foodId]);
  if ("error" in recorded) return recorded;

  const dishId = recorded.dishIds.get(input.foodId)!;
  const { error } = await supabase.from(DISH_LISTS[list]).insert({ user_id: userId, dish_id: dishId });
  // 23505 = already on the list, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[ranking] saving to a list failed", list, error.code, error.message);
    return fail("failed", "Couldn't save that. Please try again.");
  }
  return { dishId };
}

/** Takes a dish off one of your lists, by its Nutrislice food id. Returns null when it worked. */
export async function unsaveDish({ supabase, userId }: Caller, list: DishList, foodId: number): Promise<Failure | null> {
  if (!isFoodId(foodId)) return fail("not_found", "That dish couldn't be found.");
  if (!(await removeFromList(supabase, userId, list, foodId))) return fail("failed", "Couldn't remove that. Please try again.");
  return null;
}
