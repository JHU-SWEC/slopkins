"use server";

// Writes for meals and rankings. Reads are in queries.ts.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { SENTIMENT_ORDER } from "./insertion";
import { logAndRankMeal, saveDish, unsaveDish, type SaveMealInput } from "./save-meal";
import type { RankPlateInput, RankedPlate } from "./types";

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
export async function logAndRankMealAction(input: Omit<SaveMealInput, "place" | "clientId"> & {
  /** 0-based index in the sentiment group, from the comparisons. */
  position: number;
}): Promise<ActionResult & { mealId?: number; list?: RankedPlate[] }> {
  const { supabase, user } = await signedIn();
  if (!user) redirect("/login");

  const { position, ...meal } = input;
  const result = await logAndRankMeal({ supabase, userId: user.id }, { ...meal, clientId: undefined, place: { position } });
  return "error" in result ? { error: result.error } : result;
}

/** Places one of your plates on your list (see rank_plate in the migrations). */
export async function rankPlateAction(input: RankPlateInput): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to rank plates." };

  const valid =
    isId(input.mealId) &&
    SENTIMENT_ORDER.includes(input.sentiment) &&
    Number.isInteger(input.position) &&
    input.position >= 0;
  if (!valid) return { error: "Couldn't save that ranking." };

  const comment = input.comment?.trim().slice(0, 500) || null;
  const { error } = await supabase.rpc("rank_plate", {
    p_meal_id: input.mealId,
    p_sentiment: input.sentiment,
    p_position: input.position,
    p_comment: comment,
  });
  if (error) {
    console.error("[ranking] rank_plate failed", error);
    return { error: "Couldn't save that ranking. Please try again." };
  }

  // You've tried these dishes now, so they come off Want to try.
  const { data: eaten } = await supabase.from("meal_dishes").select("dish_id").eq("meal_id", input.mealId);
  const dishIds = (eaten ?? []).map((row) => row.dish_id as number);
  if (dishIds.length > 0) {
    await supabase.from("dish_alerts").delete().eq("user_id", user.id).in("dish_id", dishIds);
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

// ------------------------------------------------------------
// Want to try: dishes you've saved, stored in dish_alerts.
// dish_alerts RLS lets only you read or change your own rows.
// ------------------------------------------------------------

/**
 * Bookmark (save = true) or un-bookmark a dish on a hall's menu. Works on
 * future days too, so you can save something you see coming up.
 */
export async function setWantToTryAction(input: {
  hallSlug: string;
  menuTypeSlug: string;
  /** The menu's day, YYYY-MM-DD; anything outside the browsable week means today. */
  date: string;
  foodId: number;
  save: boolean;
}): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to save dishes." };

  const caller = { supabase, userId: user.id };
  const result = input.save ? await saveDish(caller, "want-to-try", input) : await unsaveDish(caller, "want-to-try", input.foodId);
  return result && "error" in result ? { error: result.error } : {};
}

/** Take a dish off Want to try (from the profile). */
export async function removeWantToTryAction(dishId: number): Promise<ActionResult & { total?: number }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to change your list." };
  if (!isId(dishId)) return { error: "Couldn't remove that." };

  const { error } = await supabase.from("dish_alerts").delete().eq("user_id", user.id).eq("dish_id", dishId);
  if (error) return { error: "Couldn't remove that. Please try again." };

  const { count } = await supabase.from("dish_alerts").select("dish_id", { count: "exact", head: true }).eq("user_id", user.id);
  refresh();
  return count === null ? {} : { total: count };
}

/**
 * Heart (or un-heart) a dish on a menu. You get a notification on days a
 * favorite is on the menu.
 */
export async function setFavoriteAction(input: {
  hallSlug: string;
  menuTypeSlug: string;
  /** The menu's day, YYYY-MM-DD; anything outside the browsable week means today. */
  date: string;
  foodId: number;
  favorite: boolean;
}): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to favorite dishes." };

  const caller = { supabase, userId: user.id };
  const result = input.favorite ? await saveDish(caller, "favorites", input) : await unsaveDish(caller, "favorites", input.foodId);
  return result && "error" in result ? { error: result.error } : {};
}

/** Take a dish off your favorites (from the profile). */
export async function removeFavoriteAction(dishId: number): Promise<ActionResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Log in to change your favorites." };
  if (!isId(dishId)) return { error: "Couldn't remove that." };

  const { error } = await supabase.from("dish_favorites").delete().eq("user_id", user.id).eq("dish_id", dishId);
  if (error) return { error: "Couldn't remove that. Please try again." };

  refresh();
  return {};
}
