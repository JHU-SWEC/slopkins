// Rules for which menu items can be suggested from a photo, tested against
// real FFC and Nolan's menus (see names.test.ts).
import type { HallMenu } from "@slopkins/core/halls";

export type Meal = NonNullable<HallMenu["meal"]>;

/** Stations that never make up a plate. */
export const SKIP_STATIONS = new Set(["Beverages", "Cereal Bar", "Toppings Bar"]);

/**
 * Build-your-own stations: suggested as one station chip, not item by item.
 * A list of meals limits it to those meals.
 */
const COMPOSITE_STATIONS: Record<string, Meal[] | "all"> = {
  "Salad Bar": "all",
  "Deli Bar": "all",
  "Bagel Bar": "all",
  "Omelet Bar": "all",
  BYOB: "all",
  "Waffle Bar": "all",
  "Nature Bar": "all",
  "Blue Jay Bar": ["breakfast"],
};

export function isComposite(station: string, meal: Meal | null) {
  const meals = COMPOSITE_STATIONS[station];
  return meals === "all" || (meal !== null && meals !== undefined && meals.includes(meal));
}

// A condiment word at the end of the name, unless the name combines dishes
// ("Penne Pasta and Alfredo Sauce" is a main).
const CONDIMENT =
  /^(?!.*\b(and|with)\b).*\b(Dressing|Sauce|Syrup|Ketchup|Mustard|Mayo(nnaise)?|Salsa( Verde)?|Chutney|Gravy|Butter|Crackers|Sprinkles|Topping|Vinaigrette|Crema|Relish|Compote|Marinade|Chimichurri)$/i;

// Toppings the pattern can't catch. No general "Shredded/Sliced/Diced" rule:
// it would drop "Shredded Hashbrowns".
const TOPPINGS = new Set(
  [
    "Brown Sugar",
    "Cinnamon",
    "Sour Cream",
    "Guacamole",
    "Flour Tortilla",
    "Yellow Corn Tortilla",
    "Kimchi",
    "Carrot Sticks",
    "Celery Sticks",
    "Pickled Red Onion",
    "Shredded Iceberg Lettuce",
    "Shredded Cheddar and Monterey Jack Cheese",
  ].map((name) => name.toLowerCase()),
);

/** A condiment or topping rather than something you'd photograph as food. */
export function isCondiment(name: string) {
  const trimmed = name.trim();
  return CONDIMENT.test(trimmed) || TOPPINGS.has(trimmed.toLowerCase());
}

/**
 * Key for merging the same dish listed more than once. Tags like "Halal" are
 * kept, so "Halal Turkey Bacon" never merges with "Turkey Bacon".
 */
export function normalizeName(name: string) {
  return name
    .replace(/\b\d+ ?IN\b/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Main ingredients several dishes on one menu often share. The first match
// wins, so "Chicken Sausage" counts as chicken. Burgers come first: on a
// plate they look alike whatever the patty, so "Turkey Burger" and "Veggie
// Burger" share a dropdown. Buns alone aren't burgers.
const FAMILIES: [family: string, pattern: RegExp][] = [
  ["burger", /burgers?\b(?! buns?\b)/],
  ["chicken", /\bchicken\b/],
  ["turkey", /\bturkey\b/],
  ["beef", /\b(beef|steak|brisket)\b/],
  ["pork", /\b(pork|ham)\b/],
  ["fish", /\b(fish|salmon|tilapia|cod|pollock|tuna|catfish|swai)\b/],
  ["shrimp", /\bshrimp\b/],
  ["tofu", /\btofu\b/],
];

/**
 * The main ingredient or kind of dish a dish shares with others ("chicken"
 * for "Jerk Chicken" and "Grilled Chicken Breast", "burger" for any burger),
 * or null. The scanner offers dishes of one
 * family as a single dropdown when the photo can't tell them apart.
 */
export function dishFamily(name: string): string | null {
  const key = normalizeName(name);
  return FAMILIES.find(([, pattern]) => pattern.test(key))?.[0] ?? null;
}
