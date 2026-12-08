// "Build me a plate": picks a main and up to two sides from one menu tab to fit
// a few answers (what you're in the mood for, dietary needs, macros). Plain
// rules over the menu's own data, no AI: Nutrislice's diet and allergen tags,
// nutrition, the main-dish guess (MenuDish.isMain) and community scores.
import { isComposite, isCondiment, SKIP_STATIONS, type Meal } from "@/features/plate-scan/names";
import type { MenuDish } from "@/lib/menu-parse";

export type Craving = "chicken" | "beef" | "pork" | "fish" | "vegetarian" | "any";
export type Diet = "vegetarian" | "vegan" | "halal" | "gluten-free" | "dairy-free" | "no-pork";
export type ProteinGoal = "high" | "balanced" | "light";
export type CalorieTarget = "under-500" | "500-800" | "800-plus";

export type Preferences = {
  craving: Craving;
  diets: Diet[];
  /** null: macros don't matter (or the menu posts no nutrition). */
  macros: { protein: ProteinGoal; calories: CalorieTarget } | null;
};

export type BuiltPlate = {
  main: MenuDish;
  sides: MenuDish[];
  /** Total calories when every dish posts them. */
  calories: number | null;
  protein: number | null;
};

export type BuildResult = {
  /** Best first; "Try another" steps through them. Empty when nothing fits. */
  plates: BuiltPlate[];
  /** Set when the craving couldn't be met, e.g. "No chicken on this menu, so here's the best fit." */
  note: string | null;
};

export const CRAVINGS: { value: Craving; label: string }[] = [
  { value: "chicken", label: "Chicken" },
  { value: "beef", label: "Beef" },
  { value: "pork", label: "Pork" },
  { value: "fish", label: "Fish & seafood" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "any", label: "No preference" },
];

export const DIETS: { value: Diet; label: string }[] = [
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "halal", label: "Halal" },
  { value: "gluten-free", label: "Gluten-free" },
  { value: "dairy-free", label: "Dairy-free" },
  { value: "no-pork", label: "No pork" },
];

export const PROTEIN_GOALS: { value: ProteinGoal; label: string }[] = [
  { value: "high", label: "High protein" },
  { value: "balanced", label: "Balanced" },
  { value: "light", label: "Light" },
];

export const CALORIE_TARGETS: { value: CalorieTarget; label: string; min: number; max: number }[] = [
  { value: "under-500", label: "Under 500", min: 0, max: 500 },
  { value: "500-800", label: "500–800", min: 500, max: 800 },
  { value: "800-plus", label: "800+", min: 800, max: Infinity },
];

const CHICKEN = /\b(chicken|wings?|tenders?|nuggets?)\b/i;
const BEEF = /\b(beef|steak|(cheese)?burgers?|meatballs?|meatloaf|brisket|bulgogi|pastrami|corned|ribeye|sirloin|short ribs?|barbacoa)\b/i;
const PORK = /\b(pork|bacon|ham|sausages?|carnitas|chorizo|prosciutto|pepperoni|salami|kielbasa)\b/i;
const FISH = /\b(fish|salmon|tuna|cod|tilapia|shrimp|pollock|haddock|crab|scallops?|catfish|swai|seafood|mahi|trout|sushi)\b/i;
// Poultry sausage and bacon aren't pork.
const POULTRY = /\b(chicken|turkey)\b/i;
// Not sides: drinks, desserts, and toppings the condiment list misses.
const NOT_SIDES = /\b(juice|milk|coffee|tea|soda|lemonade|water|smoothie|cookies?|brownies?|cake|pie|pudding|ice cream|cupcakes?|donuts?|doughnuts?|muffins?|cobbler|gelato|sorbet|seasoning|toppings?|sauce|syrup|dressing|fudge|sprinkles|seeds|croutons|granola|cereal|hummus|dips?|salsa|guacamole|coconut|nuts|almonds|walnuts|raisins|cranberries|honey|jam|jelly)\b|^(shredded|diced|sliced|chopped|crumbled)\b/i;
// What people usually mean by a side; these get a nudge over other small dishes.
const SIDE_LIKE = /\b(rice|potato(es)?|fries|tots|vegetables?|veggies|broccoli|green beans|beans|corn|carrots|greens|spinach|squash|brussels|cauliflower|asparagus|zucchini|peas|salad|slaw|pasta|noodles|mac|rolls?|bread|soup|plantains?|quinoa|couscous|fruit|melon|cantaloupe|apple|banana|orange|grapes|pineapple|berries)\b/i;
// Build-your-own bars hold ingredients, not dishes; the Nature Bar's fruit still makes a fine side.
const FRUIT = /\b(fruit|melon|cantaloupe|honeydew|watermelon|apples?|bananas?|oranges?|grapes|pineapple|berries|strawberries|blueberries|pears?|peaches|clementines?|kiwi|mango)\b/i;

/** How many mains and sides the search looks at; small enough to try every pairing. */
const TOP_MAINS = 8;
const TOP_SIDES = 10;
/** Most plates "Try another" steps through. */
const MAX_PLATES = 40;

function has(dish: MenuDish, tag: string) {
  return dish.tags.includes(tag);
}

function isMeatless(dish: MenuDish) {
  return has(dish, "Vegan") || has(dish, "Vegetarian");
}

function isPork(dish: MenuDish) {
  return has(dish, "Pork") || (PORK.test(dish.name) && !POULTRY.test(dish.name) && !isMeatless(dish));
}

function fits(dish: MenuDish, diet: Diet) {
  switch (diet) {
    case "vegetarian":
      return isMeatless(dish);
    case "vegan":
      return has(dish, "Vegan");
    // Meat must be labeled Halal; meatless dishes are fine. Never pork or alcohol.
    case "halal":
      return (has(dish, "Halal") || isMeatless(dish)) && !isPork(dish) && !has(dish, "Alcohol");
    case "gluten-free":
      return !has(dish, "Gluten") && !has(dish, "Wheat");
    case "dairy-free":
      return !has(dish, "Dairy");
    case "no-pork":
      return !isPork(dish);
  }
}

export function matchesCraving(dish: MenuDish, craving: Craving) {
  switch (craving) {
    case "any":
      return true;
    case "vegetarian":
      return isMeatless(dish);
    case "pork":
      return isPork(dish);
    case "fish":
      return !isMeatless(dish) && (has(dish, "Fish") || has(dish, "Shellfish") || FISH.test(dish.name));
    case "chicken":
      return !isMeatless(dish) && CHICKEN.test(dish.name);
    case "beef":
      return !isMeatless(dish) && BEEF.test(dish.name);
  }
}

/** Something you'd put on a plate as food: not a condiment, drink bar or topping. */
function isFood(dish: MenuDish) {
  return !SKIP_STATIONS.has(dish.station) && !isCondiment(dish.name);
}

function proteinOf(dish: MenuDish) {
  return dish.nutrition.protein ?? 0;
}

/** Everyone's score for the dish, or a middling one when nobody's ranked it. */
function communityScore(dish: MenuDish, scores: Record<number, { score: number }>, unranked: number) {
  return scores[dish.id]?.score ?? unranked;
}

function dishValue(dish: MenuDish, prefs: Preferences, scores: Record<number, { score: number }>, isMain: boolean, meal: Meal | null) {
  let value = communityScore(dish, scores, isMain ? 5.5 : 5);
  // A cooked dish beats one assembled at a bar (grilled chicken from the salad bar).
  if (isMain && isComposite(dish.station, meal)) value -= 1.5;
  if (!isMain && SIDE_LIKE.test(dish.name)) value += 1;
  if (prefs.macros?.protein === "high") value += proteinOf(dish) / (isMain ? 10 : 8);
  if (prefs.macros?.protein === "light") value -= (dish.calories ?? 0) / (isMain ? 250 : 150);
  return value;
}

function total(dishes: MenuDish[], pick: (dish: MenuDish) => number | null) {
  let sum = 0;
  for (const dish of dishes) {
    const value = pick(dish);
    if (value === null) return null;
    sum += value;
  }
  return sum;
}

/**
 * Every main paired with every 0–2 of the top sides (from other stations, never
 * two from one station), each scored, best first: the main's value plus a
 * share of each side's, less a penalty for missing the calorie range.
 */
function rankPlates(mains: MenuDish[], sides: MenuDish[], prefs: Preferences, scores: Record<number, { score: number }>, meal: Meal | null) {
  const target = prefs.macros ? CALORIE_TARGETS.find((t) => t.value === prefs.macros!.calories) : undefined;
  const value = new Map<MenuDish, number>();
  for (const dish of [...mains, ...sides]) value.set(dish, dishValue(dish, prefs, scores, mains.includes(dish), meal));

  const plates: { plate: BuiltPlate; score: number }[] = [];
  for (const main of mains) {
    const options = sides.filter((side) => side.station !== main.station && side.id !== main.id);
    const sideSets: MenuDish[][] = [[]];
    options.forEach((a, i) => {
      sideSets.push([a]);
      for (const b of options.slice(i + 1)) if (b.station !== a.station && b.id !== a.id) sideSets.push([a, b]);
    });
    for (const sideSet of sideSets) {
      const dishes = [main, ...sideSet];
      const calories = total(dishes, (dish) => dish.calories);
      const protein = total(dishes, (dish) => dish.nutrition.protein);
      // The main matters most; each side adds a little, so a plate gets its sides
      // unless they'd push it well out of the calorie range.
      let score = value.get(main)! + sideSet.reduce((sum, side) => sum + 0.4 * value.get(side)!, 0);
      if (target && calories !== null) {
        const miss = calories < target.min ? target.min - calories : calories > target.max ? calories - target.max : 0;
        score -= miss / 60;
      }
      // Macros asked for but a dish doesn't post them: can't promise the range.
      if (target && calories === null) score -= 2;
      plates.push({ plate: { main, sides: sideSet, calories, protein }, score });
    }
  }
  plates.sort((a, b) => b.score - a.score);

  // A different main each time first, then the next-best sides for each.
  const picked: BuiltPlate[] = [];
  const usedMains = new Set<number>();
  for (const { plate } of plates) {
    if (picked.length >= MAX_PLATES) break;
    if (usedMains.has(plate.main.id)) continue;
    usedMains.add(plate.main.id);
    picked.push(plate);
  }
  for (const { plate } of plates) {
    if (picked.length >= MAX_PLATES) break;
    if (!picked.includes(plate) && plate.sides.length > 0) picked.push(plate);
  }
  return picked;
}

const CRAVING_WORDS: Record<Craving, string> = {
  chicken: "chicken",
  beef: "beef",
  pork: "pork",
  fish: "fish or seafood",
  vegetarian: "vegetarian main",
  any: "main",
};

export function buildPlates(
  dishes: MenuDish[],
  meal: Meal | null,
  prefs: Preferences,
  scores: Record<number, { score: number }>,
  /** Dishes you've hidden from built plates (see hidden.ts). */
  hidden: ReadonlySet<number> = new Set(),
): BuildResult {
  const allowed = dishes.filter((dish) => !hidden.has(dish.id) && isFood(dish) && prefs.diets.every((diet) => fits(dish, diet)));
  // One per food id: a dish listed at two stations is still one dish.
  const unique = [...new Map(allowed.map((dish) => [dish.id, dish])).values()];

  let mainPool = unique.filter((dish) => dish.isMain);
  // A menu with no clear mains (the BLC cafe posts no nutrition): any real portion will do.
  if (mainPool.length === 0) mainPool = unique.filter((dish) => !NOT_SIDES.test(dish.name) && (dish.calories ?? 200) >= 150);

  let note: string | null = null;
  let mains = mainPool.filter((dish) => matchesCraving(dish, prefs.craving));
  if (mains.length === 0) {
    // Fall back to any dish that matches the craving, then to any main.
    mains = unique.filter((dish) => matchesCraving(dish, prefs.craving) && !NOT_SIDES.test(dish.name) && (dish.calories ?? 200) >= 150);
    if (mains.length === 0 && prefs.craving !== "any") {
      note = `No ${CRAVING_WORDS[prefs.craving]} on this menu${prefs.diets.length ? " that fits your needs" : ""}, so here's the best fit.`;
      mains = mainPool;
    }
  }
  if (mains.length === 0) return { plates: [], note: null };

  mains = mains
    .map((dish) => ({ dish, value: dishValue(dish, prefs, scores, true, meal) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_MAINS)
    .map(({ dish }) => dish);

  const mainIds = new Set(mains.map((dish) => dish.id));
  const sides = unique
    .filter((dish) => !dish.isMain && !mainIds.has(dish.id) && !NOT_SIDES.test(dish.name) && dish.station !== "Bakery")
    .filter((dish) => (dish.station === "Nature Bar" ? FRUIT.test(dish.name) : !isComposite(dish.station, meal)))
    // A real side, not a garnish, when the menu says how much it is.
    .filter((dish) => dish.calories === null || dish.calories >= 40)
    .map((dish) => ({ dish, value: dishValue(dish, prefs, scores, false, meal) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_SIDES)
    .map(({ dish }) => dish);

  return { plates: rankPlates(mains, sides, prefs, scores, meal), note };
}
