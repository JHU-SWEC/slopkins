// Made-up menus for the three Nutrislice halls, so the tests (and a local
// website) don't depend on what's being served or on reaching Nutrislice.
import { addDays, menuDays, todayISO, weekStart } from "@slopkins/core/dates";
import { halls } from "@slopkins/core/halls";
import type { FullDish, MenuTab } from "@slopkins/core/menu-types";
import { admin } from "./helpers";

const NAMES = ["Butter Chicken", "Jerk Chicken", "Garden Omelet", "Beef Chili", "Penne Alfredo", "Roasted Broccoli", "Brown Rice", "Caesar Salad"];

/** Dish ids are stable: hall and menu decide them, not the day. */
export function testDish(hallIndex: number, menuIndex: number, index: number): FullDish {
  const calories = 120 + index * 60;
  return {
    id: 900_000_000 + hallIndex * 10_000 + menuIndex * 100 + index,
    name: NAMES[index],
    station: index < 5 ? "Global Kitchen" : "Sides",
    calories,
    nutrition: {
      calories, fat: 8, saturatedFat: 2, transFat: 0, cholesterol: 40, sodium: 380, carbs: 22, fiber: 3, sugar: 4,
      addedSugar: 0, protein: 5 + index * 3, vitaminD: null, calcium: 40, iron: 2, potassium: 300,
    },
    servingSize: "4 oz",
    servingGrams: 113,
    tags: index === 4 ? ["Vegetarian", "Contains Milk"] : index > 4 ? ["Vegan"] : [],
    isMain: index < 5,
    ingredients: `Made-up ingredients for ${NAMES[index]}`,
  };
}

/** Publishes every browsable week the way scripts/sync-menus.ts does. */
export async function seedMenus() {
  const sundays = [...new Set(menuDays(todayISO()).map(weekStart))];
  await Promise.all(halls.flatMap((hall, hallIndex) => {
    if (hall.source !== "nutrislice") return [];
    const tabs: MenuTab<FullDish>[] = hall.menus.map((menu, menuIndex) => ({
      label: menu.label,
      meal: menu.meal,
      menuTypeSlug: menu.menuTypeSlug,
      dishes: NAMES.map((_, index) => testDish(hallIndex, menuIndex, index)),
      staples: [],
      ambiguousFoodIds: [],
      ambiguityScope: "hall-date",
    }));
    return sundays.map(async (sunday) => {
      const { error } = await admin.rpc("publish_menu_week", {
        p_hall: hall.slug, p_sunday: sunday, p_version: 1, p_fetched_at: new Date().toISOString(),
        p_days: Array.from({ length: 7 }, (_, day) => ({ service_date: addDays(sunday, day), tabs, observations: [] })),
      });
      if (error) throw error;
    });
  }));
}
