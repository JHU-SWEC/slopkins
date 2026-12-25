// What a menu looks like once parsed. Fetching and parsing stay on the server
// (lib/menus.ts, lib/menu-parse.ts).
import type { HallMenu } from "./halls";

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
  price?: string; // e.g. "$3.50–$4.75"; only the BLC cafe lists prices (lib/square-menu.ts)
};

// Only shown at the bottom of a dish's nutrition label, so it's left out of
// the menu sent to the browser (over a third of it) and fetched when a label
// opens. At the bottom, it fills in without moving anything above it.
export type DishDetails = {
  ingredients: string | null;
  ingredientsLabel?: string; // heading over them, when not "Ingredients" (the BLC bagel's "Toppings")
};

export type FullDish = MenuDish & DishDetails;

export type MenuTab<Dish extends MenuDish = MenuDish> = {
  label: string;
  meal: HallMenu["meal"];
  menuTypeSlug: string;
  dishes: Dish[];
  /**
   * Food ids served every day this week at this meal: the salad bar, cereal,
   * yogurt. The menu tucks them under "Always here" so the day's real dishes
   * stand out. Empty when nearly all of it never changes (Levering's kitchens).
   */
  staples: number[];
  ambiguousFoodIds?: number[];
  ambiguityScope?: "hall-date";
  fetchedAt?: number;
};

/** Nutrislice food ids are positive; the BLC cafe's and the student center's are negative. */
export function isFoodId(value: unknown): value is number {
  return Number.isSafeInteger(value) && value !== 0;
}
