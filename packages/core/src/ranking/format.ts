import { placeName, type HallSlug } from "@/lib/halls";
import type { MealType } from "./types";

/** "FFC · Lunch", just "Levering" for kitchens without a meal, "Mo's Place, Student Center" at the student center. */
export function mealTitle(meal: { hall_slug: HallSlug | null; meal: MealType | null; tabs?: string[] }): string {
  const hall = placeName(meal.hall_slug, meal.tabs, meal.hall_slug ?? "A dining hall");
  return meal.meal ? `${hall} · ${meal.meal[0].toUpperCase()}${meal.meal.slice(1)}` : hall;
}

/** "Nov 24", in New York time. */
export function mealDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

/** "Butter Chicken, Garlic Naan & Rice": a plate's dishes as its name. */
export function plateName(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "A plate";
  return `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}
