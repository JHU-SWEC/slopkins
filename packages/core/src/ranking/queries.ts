// Server-side reads for meals and rankings. Writes are in actions.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { shownName } from "../profile/shared";
import { plateTitle } from "../feed/plate-title";
import { startOfDay, todayISO } from "../dates";
import { dishNameKey, dishNamePattern } from "../dining/dish-names";
import { getHall, sourceTabs, type HallSlug } from "../halls";
import { one } from "../joined";
import { DISH_LISTS, type DishList } from "./dish-lists";
import { mealTitle } from "./format";
import { SENTIMENT_ORDER } from "./insertion";
import type {
  Dish,
  MealDish,
  MealType,
  MealWithDishes,
  RankedPlate,
  SavedPlate,
  Sentiment,
  WantToTryItem,
} from "./types";

const DISH_COLUMNS = "id, name, calories, rankable";
const MEAL_COLUMNS = `id, user_id, meal, created_at, eaten_on, photo_path, photo_deleted_at, custom_title, plate_title_sources, hall:dining_halls(slug), meal_dishes(dish_id, rank_status, dish:dishes(${DISH_COLUMNS}))`;

type DishRow = { id: number; name: string; calories: number | string | null; rankable: boolean };

function hallSlug(slug: unknown): HallSlug | null {
  return typeof slug === "string" ? (getHall(slug)?.slug ?? null) : null;
}

/** The photo to show: none once its owner has removed it. The row keeps the path (remove_meal_photo). */
function visiblePhoto(meal: { photo_path: string | null; photo_deleted_at: string | null }) {
  return meal.photo_deleted_at ? null : meal.photo_path;
}

/** Adds each dish's latest hall and station (dish_places) to its row. */
async function withPlaces(supabase: SupabaseClient, rows: DishRow[]): Promise<Map<number, Dish>> {
  const ids = [...new Set(rows.map((row) => row.id))];
  const { data } = ids.length
    ? await supabase.from("dish_places").select("dish_id, hall_slug, station").in("dish_id", ids)
    : { data: [] };
  const places = new Map(
    (data ?? []).map((p: { dish_id: number; hall_slug: string | null; station: string | null }) => [
      p.dish_id,
      p,
    ]),
  );
  return new Map(
    rows.map((row) => {
      const place = places.get(row.id);
      return [
        row.id,
        {
          id: row.id,
          name: row.name,
          calories: row.calories === null ? null : Number(row.calories),
          rankable: row.rankable,
          station: place?.station ?? null,
          hall_slug: hallSlug(place?.hall_slug),
        },
      ];
    }),
  );
}

/**
 * A user's ranked plates, best first (liked, then fine, then disliked), with
 * rank and what was on each plate. Deleted posts drop out (meals RLS hides them).
 * `orThrow`: fail when the list can't be read, instead of looking empty.
 */
export async function getRankedPlates(
  supabase: SupabaseClient,
  userId: string,
  { orThrow = false }: { orThrow?: boolean } = {},
): Promise<RankedPlate[]> {
  const { data, error } = await supabase
    .from("plate_rankings")
    .select(
      "meal_id, sentiment, score, meal:meals!inner(meal, eaten_on, created_at, photo_path, photo_deleted_at, plate_title_sources, hall:dining_halls(slug), meal_dishes(dish:dishes(name)))",
    )
    .eq("user_id", userId)
    .order("score", { ascending: false });
  if (error && orThrow) throw error;

  type Row = { meal_id: number; sentiment: Sentiment; score: number | string; meal: unknown };
  const rows = (data ?? []) as Row[];

  // Scores are in non-overlapping bands, so score order is list order; sort by
  // sentiment too in case a band was ever off.
  return SENTIMENT_ORDER.flatMap((s) => rows.filter((row) => row.sentiment === s)).flatMap((row, index) => {
    const meal = one<{
      meal: MealType | null;
      eaten_on: string;
      created_at: string;
      photo_path: string | null;
      photo_deleted_at: string | null;
      plate_title_sources: unknown;
      hall: unknown;
      meal_dishes: { dish: unknown }[];
    }>(
      row.meal,
    );
    if (!meal) return [];
    return [
      {
        meal_id: row.meal_id,
        sentiment: row.sentiment,
        score: Number(row.score),
        rank: index + 1,
        hall_slug: hallSlug(one<{ slug: string }>(meal.hall)?.slug),
        meal: meal.meal,
        created_at: meal.created_at,
        eaten_on: meal.eaten_on,
        dish_names: (meal.meal_dishes ?? []).flatMap((md) => one<{ name: string }>(md.dish)?.name ?? []),
        photo_path: visiblePhoto(meal),
        tabs: sourceTabs(meal.plate_title_sources),
      },
    ];
  });
}

type MealRow = {
  id: number;
  user_id: string;
  meal: MealType | null;
  created_at: string;
  eaten_on: string;
  photo_path: string | null;
  photo_deleted_at: string | null;
  custom_title: string | null;
  plate_title_sources: unknown;
  hall: unknown;
  meal_dishes: { dish_id: number; rank_status: MealDish["rank_status"]; dish: unknown }[];
};

async function toMeals(supabase: SupabaseClient, rows: MealRow[]): Promise<MealWithDishes[]> {
  const dishes = await withPlaces(
    supabase,
    rows.flatMap((row) => row.meal_dishes.flatMap((md) => one<DishRow>(md.dish) ?? [])),
  );
  return rows.flatMap((row) => {
    const slug = hallSlug(one<{ slug: string }>(row.hall)?.slug);
    if (!slug) return [];
    return [
      {
        id: row.id,
        user_id: row.user_id,
        hall_slug: slug,
        meal: row.meal,
        created_at: row.created_at,
        eaten_on: row.eaten_on,
        photo_path: visiblePhoto(row),
        custom_title: row.custom_title,
        tabs: sourceTabs(row.plate_title_sources),
        dishes: row.meal_dishes.flatMap((md) => {
          const dish = dishes.get(md.dish_id);
          // The meal's hall is where this dish was eaten, so prefer it.
          return dish
            ? [{ meal_id: row.id, dish_id: md.dish_id, rank_status: md.rank_status, dish: { ...dish, hall_slug: slug } }]
            : [];
        }),
      },
    ];
  });
}

export async function getMeal(supabase: SupabaseClient, mealId: number): Promise<MealWithDishes | null> {
  if (!Number.isInteger(mealId) || mealId <= 0) return null;
  const { data } = await supabase.from("meals").select(MEAL_COLUMNS).eq("id", mealId)
    .not("dining_hall_id", "is", null) // a text post can't be ranked
    .maybeSingle();
  if (!data) return null;
  return (await toMeals(supabase, [data as MealRow]))[0] ?? null;
}

/** A user's recent plates still waiting to be ranked, newest first. */
export async function getMealsWithPendingDishes(
  supabase: SupabaseClient,
  userId: string,
): Promise<MealWithDishes[]> {
  // Filtered in the database: only meals with a pending dish come back (the
  // !inner `pending` embed), so the usual answer is zero rows, not 30 meals.
  const { data } = await supabase
    .from("meals")
    .select(`${MEAL_COLUMNS}, pending:meal_dishes!inner(rank_status)`)
    .eq("user_id", userId)
    .eq("pending.rank_status", "pending")
    .order("created_at", { ascending: false })
    .limit(30);
  return toMeals(supabase, (data ?? []) as MealRow[]);
}

/** The dishes on one of your lists as Nutrislice food ids, for the bookmarks and hearts on a menu. */
export async function getListFoodIds(supabase: SupabaseClient, userId: string, list: DishList): Promise<number[]> {
  const { data } = await supabase.from(DISH_LISTS[list]).select("dish:dishes(nutrislice_food_id)").eq("user_id", userId);
  return ((data ?? []) as { dish: unknown }[]).flatMap((row) => {
    const id = one<{ nutrislice_food_id: number }>(row.dish)?.nutrislice_food_id;
    return typeof id === "number" ? [id] : [];
  });
}

/**
 * A profile's Want to Try tab in one call (get_want_to_try): dishes bookmarked
 * on menus and plates saved from posts, both newest first. Public; only the
 * owner can change them.
 */
export async function getWantToTryTab(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ wantToTry: WantToTryItem[]; savedPlates: SavedPlate[] }> {
  const { data, error } = await supabase.rpc("get_want_to_try", { p_user_id: userId });
  if (error) console.error("[get_want_to_try]", error.message);
  const result = (data ?? {}) as {
    dishes?: { saved_at: string; dish: DishRow & { hall_slug: string | null; station: string | null } }[];
    plates?: SavedPlate[];
  };
  return {
    wantToTry: (result.dishes ?? []).map(({ saved_at, dish }) => ({
      saved_at,
      dish: {
        id: dish.id,
        name: dish.name,
        calories: dish.calories === null ? null : Number(dish.calories),
        rankable: dish.rankable,
        station: dish.station,
        hall_slug: hallSlug(dish.hall_slug),
      },
    })),
    savedPlates: result.plates ?? [],
  };
}

/** An item's community score: the average of every ranked plate it was on. */
export type DishScore = { score: number; plates: number };

/**
 * Community scores for menu items, keyed by Nutrislice food id (what menus
 * use). Items no ranked plate has included are left out.
 *
 * A dish's score counts every plate any of its rows was on: Nutrislice gives
 * one dish several food ids and spellings over time (dish_scores_by_name,
 * dish-names.ts). Falls back to each id's own plates (the dish_scores view)
 * if the database doesn't have that function yet.
 */
export async function getDishScoresByFoodId(
  supabase: SupabaseClient,
  foodIds: number[],
): Promise<Record<number, DishScore>> {
  if (foodIds.length === 0) return {};
  const ids = [...new Set(foodIds)];
  const byFoodId: Record<number, DishScore> = {};
  const { data: merged, error } = await supabase.rpc("dish_scores_by_name", { p_food_ids: ids });
  if (!error) {
    for (const row of (merged ?? []) as { nutrislice_food_id: number; avg_score: number | string | null; num_rankings: number }[]) {
      if (row.avg_score === null) continue;
      byFoodId[row.nutrislice_food_id] = { score: Number(row.avg_score), plates: Number(row.num_rankings) };
    }
    return byFoodId;
  }

  // One round trip: each dish with its score embedded (PostgREST follows the
  // view's dish_id to dishes). !inner leaves out dishes nobody has ranked.
  const { data } = await supabase
    .from("dishes")
    .select("nutrislice_food_id, dish_scores!inner(avg_score, num_rankings)")
    .in("nutrislice_food_id", ids);
  for (const row of (data ?? []) as { nutrislice_food_id: number; dish_scores: unknown }[]) {
    const score = one<{ avg_score: number | string | null; num_rankings: number }>(row.dish_scores);
    if (!score || score.avg_score === null) continue;
    byFoodId[row.nutrislice_food_id] = { score: Number(score.avg_score), plates: Number(score.num_rankings) };
  }
  return byFoodId;
}

/** A plate someone ranked today, for Explore's "Ranked today". */
export type TodayPlate = {
  meal_id: number;
  score: number;
  sentiment: Sentiment;
  title: string;
  /** "Kyle Li · FFC · Lunch". */
  detail: string;
  photo_path: string | null;
};

/** What a plate row needs from the meal, embedded from plate_rankings. */
const PLATE_ROW_MEAL =
  "id, meal, photo_path, photo_deleted_at, custom_title, plate_title_sources, hall:dining_halls(slug), meal_dishes(dish:dishes(id, name)), profile:profiles!meals_user_id_fkey!inner(username, display_name)";

type PlateRowData = {
  score: number | string;
  sentiment: Sentiment;
  meals: {
    id: number;
    meal: MealType | null;
    photo_path: string | null;
    photo_deleted_at: string | null;
    custom_title: string | null;
    plate_title_sources: unknown;
    hall: unknown;
    meal_dishes: { dish: unknown }[];
    profile: unknown;
  };
};

/** A ranked plate as a TodayPlate row: its name, who and where, score and photo. */
function toPlateRows(rows: PlateRowData[]): TodayPlate[] {
  return rows.flatMap(({ score, sentiment, meals: meal }) => {
    const profile = one<{ username: string; display_name: string | null }>(meal.profile);
    if (!profile) return [];
    const dishes = meal.meal_dishes.flatMap(({ dish }) => {
      const d = one<{ id: number; name: string }>(dish);
      return d ? [d] : [];
    });
    const where = mealTitle({
      hall_slug: hallSlug(one<{ slug: string }>(meal.hall)?.slug),
      meal: meal.meal,
      tabs: sourceTabs(meal.plate_title_sources),
    });
    return [
      {
        meal_id: meal.id,
        score: Number(score),
        sentiment,
        title: meal.custom_title || plateTitle(dishes, meal.meal),
        detail: `${shownName(profile)} · ${where}`,
        photo_path: visiblePhoto(meal),
      },
    ];
  });
}

/**
 * The plates ranked today (since midnight in Baltimore), newest first, from
 * everyone. Deleted or reported meals, blocked people and accounts still on
 * a placeholder username drop out through RLS (the !inner joins).
 */
export async function getRankedToday(supabase: SupabaseClient, limit = 5): Promise<TodayPlate[]> {
  const { data, error } = await supabase
    .from("plate_rankings")
    .select(`score, sentiment, created_at, meals!inner(${PLATE_ROW_MEAL})`)
    .gte("created_at", startOfDay(todayISO()))
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) console.error("getRankedToday failed", error);
  return toPlateRows((data ?? []) as unknown as PlateRowData[]);
}

/**
 * The best-liked plates with a photo that a dish was on, for the menu's dish
 * sheet: a look at the dish on a real plate. Matched by name, not food id,
 * because Nutrislice gives one dish several ids and spellings over time
 * (dish-names.ts), and today's id alone misses most of its plates.
 *
 * Highest score first, newer first on a tie. Plates without a photo, or whose
 * photo was removed, are left out in the query, so `limit` photos come back
 * when there are that many. Same rows and RLS as getRankedToday. `with_dish`
 * is a second, filtered embed of meal_dishes, so meal_dishes still lists the
 * whole plate.
 */
export async function getTopPlatesWithDish(
  supabase: SupabaseClient,
  name: string,
  limit = 3,
  { orThrow = false } = {},
): Promise<TodayPlate[]> {
  const fail = (error: unknown) => {
    if (orThrow) throw error;
    console.error("getTopPlatesWithDish failed", error);
    return [];
  };
  const pattern = dishNamePattern(name);
  if (!pattern) return [];
  const key = dishNameKey(name);
  const { data: dishes, error: dishError } = await supabase.from("dishes").select("id, name").ilike("name", pattern).limit(100);
  if (dishError) return fail(dishError);
  const ids = (dishes ?? []).filter((dish) => dishNameKey(dish.name) === key).map((dish) => dish.id);
  if (ids.length === 0) return [];

  const { data, error } = await supabase
    .from("plate_rankings")
    .select(`score, sentiment, created_at, meals!inner(${PLATE_ROW_MEAL}, with_dish:meal_dishes!inner(dish_id))`)
    .in("meals.with_dish.dish_id", ids)
    .not("meals.photo_path", "is", null)
    .is("meals.photo_deleted_at", null)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return fail(error);
  return toPlateRows((data ?? []) as unknown as PlateRowData[]);
}
