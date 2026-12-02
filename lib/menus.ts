// A day's menu for a hall, from Nutrislice. Each menu's week is fetched once
// and cached (see getWeek), since menus rarely change and Nutrislice is slow.
// Server-only: Nutrislice doesn't allow browser requests (no CORS).
import "server-only";
import { cacheLife } from "next/cache";
import { currentMeal, weekStart } from "@/lib/dates";
import type { Hall, HallMenu } from "@/lib/halls";

const NUTRISLICE = "https://hopkinsdining.api.nutrislice.com/menu/api";

// Nutrition per serving. null means Nutrislice doesn't list that value.
export type Nutrition = {
  calories: number | null;
  fat: number | null; // g
  saturatedFat: number | null; // g
  transFat: number | null; // g
  cholesterol: number | null; // mg
  sodium: number | null; // mg
  carbs: number | null; // g
  fiber: number | null; // g
  sugar: number | null; // g
  addedSugar: number | null; // g
  protein: number | null; // g
  vitaminD: number | null; // mcg
  calcium: number | null; // mg
  iron: number | null; // mg
  potassium: number | null; // mg
};

// What the menu list needs for every dish: names, calories, sorting by macros,
// and the meal cart's totals (which sum the whole label, so all of Nutrition).
export type MenuDish = {
  id: number;
  name: string;
  station: string;
  calories: number | null;
  nutrition: Nutrition;
  servingSize: string | null; // e.g. "4 oz"
  servingGrams: number | null; // serving weight, for comparing per 100 g
  tags: string[]; // e.g. "Vegan", "Contains Milk"
  isMain: boolean; // an entrée rather than a side, topping or drink; see isMainDish
};

// Only shown at the bottom of a dish's nutrition label, so it's left out of
// the menu sent to the browser (over a third of it) and fetched when a label
// opens. At the bottom, it fills in without moving anything above it.
export type DishDetails = {
  ingredients: string | null;
};

export type FullDish = MenuDish & DishDetails;

export type MenuTab<Dish extends MenuDish = MenuDish> = {
  label: string;
  meal: HallMenu["meal"];
  menuTypeSlug: string;
  dishes: Dish[];
};

// Only the Nutrislice fields we use.
type NutrisliceWeek = {
  days?: {
    date: string;
    menu_items?: {
      position?: number;
      station_id?: number | null;
      text?: string | null;
      is_section_title?: boolean;
      is_station_header?: boolean;
      food?: {
        id: number;
        name: string;
        ingredients?: string | null;
        rounded_nutrition_info?: Record<string, number | null> | null;
        serving_size_info?: {
          serving_size_amount?: string | null;
          serving_size_unit?: string | null;
        } | null;
        icons?: { food_icons?: { name?: string | null }[] } | null;
      } | null;
    }[];
  }[];
};

/**
 * Every tab on the hall's menu page, with the dishes for a YYYY-MM-DD date.
 * Dishes include their label details; use listMenus for what the browser gets.
 */
export async function getMenus(hall: Hall, date: string): Promise<MenuTab<FullDish>[]> {
  return Promise.all(
    hall.menus.map(async (menu) => ({
      label: menu.label,
      meal: menu.meal,
      menuTypeSlug: menu.menuTypeSlug,
      dishes: (await getWeek(hall.schoolSlug, menu.menuTypeSlug, weekStart(date)))[date] ?? [],
    })),
  );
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
  const [y, m, d] = sunday.split("-");
  const res = await fetch(
    `${NUTRISLICE}/weeks/school/${schoolSlug}/menu-type/${menuTypeSlug}/${y}/${m}/${d}/`,
  );
  if (!res.ok) throw new Error(`Nutrislice returned ${res.status} for ${menuTypeSlug}`);
  const week = (await res.json()) as NutrisliceWeek;
  return Object.fromEntries((week.days ?? []).map((day) => [day.date, toDishes(day.menu_items ?? [])]));
}

type NutrisliceItem = NonNullable<NonNullable<NutrisliceWeek["days"]>[number]["menu_items"]>[number];

function isHeader(item: NutrisliceItem) {
  return Boolean(item.is_station_header || item.is_section_title || (!item.food && item.text));
}

function toDishes(items: NutrisliceItem[]) {
  // Every item carries its station's id, and each station has a header item
  // with its name. position restarts in every station, so it only orders
  // items within a station; stations go in the order their headers appear.
  const headers = new Map<number, { name: string; order: number }>();
  items.forEach((item, index) => {
    if (isHeader(item) && item.station_id != null && !headers.has(item.station_id)) {
      headers.set(item.station_id, { name: item.text?.trim() || "Menu", order: index });
    }
  });
  // Items without a station id (none seen so far) keep the old behavior: the
  // last header before them in the list.
  let lastHeader = "Menu";
  let lastOrder = -1;
  const placed = items.flatMap((item, index) => {
    if (isHeader(item)) {
      lastHeader = item.text?.trim() || "Menu";
      lastOrder = index;
      return [];
    }
    const header = item.station_id != null ? headers.get(item.station_id) : undefined;
    return [{ item, index, station: header?.name ?? lastHeader, order: header?.order ?? lastOrder }];
  });
  placed.sort((a, b) => a.order - b.order || (a.item.position ?? 0) - (b.item.position ?? 0) || a.index - b.index);

  const dishes: FullDish[] = [];
  const seen = new Set<string>();
  for (const { item, station } of placed) {
    const food = item.food;
    if (!food?.id || !food.name?.trim()) continue;
    // Nutrislice sometimes lists a dish twice in one station.
    if (seen.has(`${station}:${food.id}`)) continue;
    seen.add(`${station}:${food.id}`);

    const nutrition = toNutrition(food.rounded_nutrition_info ?? {});
    const serving = food.serving_size_info;
    const servingGrams = toGrams(serving?.serving_size_amount, serving?.serving_size_unit);
    dishes.push({
      id: food.id,
      name: food.name.trim(),
      station,
      calories: nutrition.calories,
      nutrition,
      servingSize: serving?.serving_size_amount
        ? `${serving.serving_size_amount} ${serving.serving_size_unit ?? ""}`.trim()
        : null,
      servingGrams,
      ingredients: food.ingredients?.trim() || null,
      tags: (food.icons?.food_icons ?? []).flatMap((icon) => (icon.name ? [icon.name] : [])),
      isMain: isMainDish(food.name, servingGrams, nutrition),
    });
  }
  return dishes;
}

// Nutrislice doesn't say which dishes are entrées (food_category is always
// empty, and station names are unreliable), so guess from the numbers: a main
// is a real portion with real protein and calories. Tuned on actual JHU menus.
const OZ = 28.3495;
// Protein-heavy extras that pass the numbers but aren't a meal on their own.
const NOT_MAINS =
  /\b(cheerios|loops|charms|puffs|flakes|toast crunch|cereal|granola|oatmeal|yogurt|milk|bread|seasoning|sauce|dressing|liquid egg|egg salad|salami|edamame|juice|chips and)\b|^(halal )?pepperoni$/i;
// Entrées that are lighter on protein, like cheese pizza or a veggie bowl.
const MAIN_NAMES = /\b(pizza|bowl|pho|burrito|sandwich|wrap|lasagna|alfredo|curry|dumplings)\b/i;

function isMainDish(name: string, grams: number | null, n: Nutrition) {
  if (!grams || n.calories === null || NOT_MAINS.test(name)) return false;
  if (grams >= 3 * OZ && n.calories >= 150 && (n.protein ?? 0) >= 12) return true;
  return MAIN_NAMES.test(name) && grams >= 4 * OZ && n.calories >= 200;
}

const GRAMS_PER_UNIT: Record<string, number> = { g: 1, oz: OZ, lb: 453.592 };

// Nearly every Nutrislice serving is in oz. Volume units like "cup" can't be
// turned into a weight, so those return null.
function toGrams(amount?: string | null, unit?: string | null) {
  const value = Number(amount);
  const perUnit = GRAMS_PER_UNIT[unit?.trim().toLowerCase() ?? ""];
  return value > 0 && perUnit ? value * perUnit : null;
}

function toNutrition(raw: Record<string, number | null>): Nutrition {
  // Round like a nutrition label: whole numbers, one decimal under 10.
  const get = (key: string, whole = false) => {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return whole || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  };
  return {
    calories: get("calories", true),
    fat: get("g_fat"),
    saturatedFat: get("g_saturated_fat"),
    transFat: get("g_trans_fat"),
    cholesterol: get("mg_cholesterol"),
    sodium: get("mg_sodium"),
    carbs: get("g_carbs"),
    fiber: get("g_fiber"),
    sugar: get("g_sugar"),
    addedSugar: get("g_added_sugar"),
    protein: get("g_protein"),
    vitaminD: get("mcg_vitamin_d"),
    calcium: get("mg_calcium"),
    iron: get("mg_iron"),
    potassium: get("mg_potassium"),
  };
}
