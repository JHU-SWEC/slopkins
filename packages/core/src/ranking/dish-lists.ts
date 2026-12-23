import type { SupabaseClient } from "@supabase/supabase-js";

/** Want to try (dish_alerts) and Favorites (dish_favorites). RLS lets you read or change only your own rows. */
export const DISH_LISTS = { "want-to-try": "dish_alerts", favorites: "dish_favorites" } as const;
export type DishList = keyof typeof DISH_LISTS;

/** Takes a dish off one of your lists, by its Nutrislice food id. False when it couldn't. */
export async function removeFromList(supabase: SupabaseClient, userId: string, list: DishList, foodId: number): Promise<boolean> {
  const { data: dish, error: notRead } = await supabase.from("dishes").select("id").eq("nutrislice_food_id", foodId).maybeSingle();
  if (notRead) return false;
  if (!dish) return true;
  const { error } = await supabase.from(DISH_LISTS[list]).delete().eq("user_id", userId).eq("dish_id", dish.id);
  return !error;
}

/** Takes a dish off Want to try from the profile, by its own id. */
export async function removeWantToTry(supabase: SupabaseClient, userId: string, dishId: number): Promise<{ error?: string; total?: number }> {
  if (!Number.isInteger(dishId) || dishId <= 0) return { error: "Couldn't remove that." };
  const { error } = await supabase.from("dish_alerts").delete().eq("user_id", userId).eq("dish_id", dishId);
  if (error) return { error: "Couldn't remove that. Please try again." };
  const { count } = await supabase.from("dish_alerts").select("dish_id", { count: "exact", head: true }).eq("user_id", userId);
  return count === null ? {} : { total: count };
}
