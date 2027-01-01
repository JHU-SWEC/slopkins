"use server";

// Writes for meals and rankings. Reads are in @slopkins/core/ranking/queries.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { removeWantToTry, type DishList } from "@slopkins/core/ranking/dish-lists";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { SENTIMENT_ORDER } from "@slopkins/core/ranking/insertion";
import { logAndRankMeal, saveDish, unsaveDish, type SaveDishInput, type SaveMealInput } from "./save-meal";
import type { RankedPlate, RankPlateInput } from "@slopkins/core/ranking/types";

export type ActionResult = { error?: string };

function isId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  return { supabase, user };
}

/**
 * Saves today's meal and its ranking together (logAndRankMeal in save-meal.ts).
 * On success, returns the new meal's id and your updated list.
 */
export async function logAndRankMealAction(input: Omit<SaveMealInput, "place"> & {
  /** 0-based index in the sentiment group, from the comparisons. */
  position: number;
}): Promise<ActionResult & { mealId?: number; list?: RankedPlate[] }> {
  const { supabase, user } = await signedIn();
  if (!user) redirect(loginPath("/rank"));

  const { position, ...meal } = input;
  const result = await logAndRankMeal({ supabase, userId: user.id }, { ...meal, place: { position } });
  return "error" in result ? { error: result.error } : result;
}

/** Places one of your plates on your list, or moves it (see rank_plate in the migrations). */
export async function rankPlateAction(input: RankPlateInput): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to rank plates." };

  const valid =
    isId(input.mealId) &&
    SENTIMENT_ORDER.includes(input.sentiment) &&
    Number.isInteger(input.position) &&
    input.position >= 0;
  if (!valid) return { error: "Couldn't save that ranking." };

  // Ranked before: this only changes its place.
  const { data: before } = await supabase.from("plate_rankings").select("meal_id").eq("meal_id", input.mealId).maybeSingle();
  const { error } = await supabase.rpc("rank_plate", {
    p_meal_id: input.mealId,
    p_sentiment: input.sentiment,
    p_position: input.position,
  });
  if (error) {
    console.error("[ranking] rank_plate failed", error);
    return { error: "Couldn't save that ranking. Please try again." };
  }

  // You've tried these dishes now, so they come off Want to try. Not when
  // changing a ranking: one saved since then was meant to stay.
  if (!before) {
    const { data: eaten } = await supabase.from("meal_dishes").select("dish_id").eq("meal_id", input.mealId);
    const dishIds = (eaten ?? []).map((row) => row.dish_id as number);
    if (dishIds.length > 0) {
      await supabase.from("dish_alerts").delete().eq("user_id", user.id).in("dish_id", dishIds);
    }
  }

  refresh();
  return {};
}

/** Put a plate back in the queue, to rank it (again). */
export async function rerankPlateAction(mealId: number): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to rank plates." };
  if (!isId(mealId)) return { error: "Couldn't update that plate." };

  // RLS only allows rows on your own meals. Includes 'unrankable' rows from
  // before plates of sides could be ranked.
  const { error } = await supabase.from("meal_dishes").update({ rank_status: "pending" }).eq("meal_id", mealId);
  if (error) return { error: "Couldn't update that plate. Please try again." };

  refresh();
  return {};
}

/**
 * Puts a dish on a hall's menu on one of your lists, or takes it off: Want to
 * Try (the bookmark) or favorites (the heart, which tells you on days it's
 * served). Works on future days too, so you can save something coming up.
 */
export async function setSavedAction(
  list: DishList,
  input: SaveDishInput & { save: boolean },
): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to save dishes." };

  const caller = { supabase, userId: user.id };
  const result = input.save ? await saveDish(caller, list, input) : await unsaveDish(caller, list, input.foodId);
  return result && "error" in result ? { error: result.error } : {};
}

/** Take a dish off Want to try (from the profile). */
export async function removeWantToTryAction(dishId: number): Promise<ActionResult & { total?: number }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to change your list." };
  const result = await removeWantToTry(supabase, user.id, dishId);
  if (!result.error) refresh();
  return result;
}
