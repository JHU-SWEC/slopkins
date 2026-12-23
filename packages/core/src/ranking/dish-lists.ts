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
