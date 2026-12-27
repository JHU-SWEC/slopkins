import { createHash } from "node:crypto";
import type { Nutrition } from "@slopkins/core/menu-types";

// For the halls whose menus don't come from Nutrislice: the BLC cafe
// (square-menu.ts) and the student center (stuce-menu.ts).

/** Neither posts any nutrition. */
export const NO_NUTRITION: Nutrition = {
  calories: null, fat: null, saturatedFat: null, transFat: null, cholesterol: null, sodium: null, carbs: null,
  fiber: null, sugar: null, addedSugar: null, protein: null, vitaminD: null, calcium: null, iron: null, potassium: null,
};

/**
 * A dish id from text that names the dish. Dishes are keyed by numeric
 * Nutrislice food ids (dishes.nutrislice_food_id), which are positive, so
 * these are stable negative numbers. Changing the text makes it a new dish.
 */
export function hashedFoodId(text: string): number {
  const hex = createHash("sha256").update(text).digest("hex").slice(0, 12); // 48 bits
  return -(parseInt(hex, 16) + 1);
}
