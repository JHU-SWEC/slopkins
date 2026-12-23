// Show nutrition per serving, or scaled to 100 g so dishes with different
// serving sizes (1 oz of sauce vs 6 oz of chicken) can be compared.
import type { MenuDish, Nutrition } from "./menu-types";

export type Basis = "serving" | "100g";

/** Round like a nutrition label: whole calories, one decimal under 10. */
export function roundLikeLabel(key: keyof Nutrition, amount: number) {
  return key === "calories" || amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10;
}

/** Every value times factor; a null factor gives all-null values. */
function scaled(nutrition: Nutrition, factor: number | null): Nutrition {
  const result = {} as Nutrition;
  for (const [key, value] of Object.entries(nutrition) as [keyof Nutrition, number | null][]) {
    result[key] = value === null || factor === null ? null : roundLikeLabel(key, value * factor);
  }
  return result;
}

/**
 * The dish's nutrition on the given basis. Per 100 g needs the serving
 * weight, so dishes without one get all-null values.
 */
export function nutritionFor(dish: MenuDish, basis: Basis): Nutrition {
  if (basis === "serving") return dish.nutrition;
  return scaled(dish.nutrition, dish.servingGrams ? 100 / dish.servingGrams : null);
}

/** The dish's nutrition for any number of servings, e.g. 1.5. */
export function nutritionForServings(dish: MenuDish, servings: number): Nutrition {
  return scaled(dish.nutrition, servings);
}

export type MealTotals = {
  nutrition: Nutrition;
  // Nutrients some dish doesn't list, so their totals may be low.
  incomplete: Set<keyof Nutrition>;
};

/**
 * Total nutrition for a meal. Missing values count as zero, and a nutrient
 * is null only when no dish lists it.
 */
export function mealTotals(items: { dish: MenuDish; servings: number }[]): MealTotals {
  const sums = {} as Record<keyof Nutrition, number | null>;
  const incomplete = new Set<keyof Nutrition>();
  for (const { dish, servings } of items) {
    for (const [key, value] of Object.entries(dish.nutrition) as [keyof Nutrition, number | null][]) {
      if (!(key in sums)) sums[key] = null;
      if (value === null) incomplete.add(key);
      else sums[key] = (sums[key] ?? 0) + value * servings;
    }
  }
  const nutrition = {} as Nutrition;
  for (const [key, sum] of Object.entries(sums) as [keyof Nutrition, number | null][]) {
    nutrition[key] = sum === null ? null : roundLikeLabel(key, sum);
    if (sum === null) incomplete.delete(key);
  }
  return { nutrition, incomplete };
}

// FDA Daily Values for a 2,000 calorie diet, used for the % column.
const DAILY_VALUES: Partial<Record<keyof Nutrition, number>> = {
  fat: 78,
  saturatedFat: 20,
  cholesterol: 300,
  sodium: 2300,
  carbs: 275,
  fiber: 28,
  addedSugar: 50,
  protein: 50,
  vitaminD: 20,
  calcium: 1300,
  iron: 18,
  potassium: 4700,
};

/** One line of a nutrition label. */
export type LabelRow = {
  key: keyof Nutrition;
  label: string;
  unit: string;
  indent?: boolean;
  bold?: boolean;
};

export const MACRO_ROWS: LabelRow[] = [
  { key: "fat", label: "Total Fat", unit: "g", bold: true },
  { key: "saturatedFat", label: "Saturated Fat", unit: "g", indent: true },
  { key: "transFat", label: "Trans Fat", unit: "g", indent: true },
  { key: "cholesterol", label: "Cholesterol", unit: "mg", bold: true },
  { key: "sodium", label: "Sodium", unit: "mg", bold: true },
  { key: "carbs", label: "Total Carbohydrate", unit: "g", bold: true },
  { key: "fiber", label: "Dietary Fiber", unit: "g", indent: true },
  { key: "sugar", label: "Total Sugars", unit: "g", indent: true },
  { key: "addedSugar", label: "Includes Added Sugars", unit: "g", indent: true },
  { key: "protein", label: "Protein", unit: "g", bold: true },
];

export const MINERAL_ROWS: LabelRow[] = [
  { key: "vitaminD", label: "Vitamin D", unit: "mcg" },
  { key: "calcium", label: "Calcium", unit: "mg" },
  { key: "iron", label: "Iron", unit: "mg" },
  { key: "potassium", label: "Potassium", unit: "mg" },
];

/** How much of a day's worth `value` is, or null when there's no daily value for it. */
export function dailyPercent(key: keyof Nutrition, value: number | null): number | null {
  const daily = DAILY_VALUES[key];
  return value !== null && daily ? Math.round((value / daily) * 100) : null;
}
