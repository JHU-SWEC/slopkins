import type { SupabaseClient } from "@supabase/supabase-js";
import { todayISO } from "@/lib/dates";
import { halls } from "@/lib/halls";
import { getMenus } from "@/lib/menus";

/** Where a dish is served today: a hall, with its meals or kitchens. */
export type MenuPlace = { hall: { slug: string; name: string }; labels: string[] };

/** One of your favorite dishes, and where it's on today's menu (empty if nowhere). */
export type FavoriteDish = {
  dishId: number;
  foodId: number;
  name: string;
  /** When you favorited it, ISO. */
  since: string;
  today: MenuPlace[];
};

// Supabase can return a joined row as an object or a one-item list. Normalize it.
function one<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

/**
 * Your favorites, newest first, each with where it's served today. Private:
 * RLS only returns your own rows, so pass the signed-in user's id. Reads the
 * same cached weekly menus as the menu pages, so it's cheap. Used by the
 * profile's Favorites tab and the "on today's menu" notification.
 */
export async function getFavorites(supabase: SupabaseClient, userId: string): Promise<FavoriteDish[]> {
  const { data, error } = await supabase
    .from("dish_favorites")
    .select("created_at, dish:dishes(id, nutrislice_food_id, name)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const favorites = ((data ?? []) as { created_at: string; dish: unknown }[]).flatMap((row) => {
    const dish = one<{ id: number; nutrislice_food_id: number; name: string }>(row.dish);
    return dish
      ? [
          {
            dishId: dish.id,
            foodId: dish.nutrislice_food_id,
            name: dish.name,
            // Same ISO format as other timestamps, so they compare as strings.
            since: new Date(row.created_at).toISOString(),
            today: [] as MenuPlace[],
          },
        ]
      : [];
  });
  if (favorites.length === 0) return favorites;

  const byFoodId = new Map(favorites.map((favorite) => [favorite.foodId, favorite]));
  const today = todayISO();
  // One hall's menu failing to load just leaves that hall out.
  const menus = await Promise.all(
    halls.map(async (hall) => ({ hall, tabs: await getMenus(hall, today).catch(() => []) })),
  );
  for (const { hall, tabs } of menus) {
    for (const tab of tabs) {
      for (const dish of tab.dishes) {
        const favorite = byFoodId.get(dish.id);
        if (!favorite) continue;
        let place = favorite.today.find((p) => p.hall.slug === hall.slug);
        if (!place) {
          place = { hall: { slug: hall.slug, name: hall.name }, labels: [] };
          favorite.today.push(place);
        }
        if (!place.labels.includes(tab.label)) place.labels.push(tab.label);
      }
    }
  }
  return favorites;
}
