export type PlateDish = {
  id: number;
  name: string;
  source?: { tab: string; station: string } | null;
};

const MAX_LENGTH = 50;
const DEFAULT_TITLE = "Dining Hall Plate";
const QUALIFIER = /\b(?:vegan|vegetarian|halal|kosher|spicy|gluten[- ]free|dairy[- ]free|low[- ]sodium)\b/gi;
const DISH_TYPE = /\b(?:lasagna|pizza|burger|sandwich|omelet|salad|burrito|tacos?|curry|chili|soup|pasta|wrap|waffles?|bagels?)\b/i;

// Each dish gets a role from its name alone, using these precompiled regexes:
// a few microseconds per plate, no data beyond the names.
//
// Condiments and add-ins are matched on the end of the name's head (the part
// before "with"/"in"), so "Pasta in Vodka Sauce" is still a dish while
// "Caesar Dressing" and "Chocolate Chips" are not.
const CONDIMENT = /\b(?:dressing|sauce|vinaigrette|syrup|gravy|ketchup|mustard|mayo(?:nnaise)?|aioli|salsa|butter|margarine|jam|jelly|honey|oil|vinegar|sour cream|cream cheese|relish|sriracha)$/i;
const ADD_IN = /\b(?:croutons?|seeds|bits|sprinkles|granola|chips|sugar|raisins|whipped cream|crispy onions|(?:tortilla|wonton) strips|(?:shredded|grated) (?:\w+ )?(?:cheese|cheddar|mozzarella|parmesan|lettuce|carrots?|cabbage))$/i;
const GREENS = /^(?:(?:chopped|baby|fresh) )?(?:romaine(?: lettuce| hearts)?|spinach|arugula|kale|spring mix|(?:mixed|field) greens|(?:iceberg |green leaf )?lettuce)$/i;
// "Diced Tofu", "Sliced Turkey": a cut-up piece from a salad or build-your-own bar.
const PREPPED = /^(?:diced|cubed|sliced|chopped|crumbled|shredded|grated|julienned)\b/i;
// One word of the name says what the dish is. A main is the plate's protein or
// dish; a staple (yogurt, oatmeal, a bagel) is named as itself, never by what's on it.
const MAIN_WORD = /^(?:\p{L}+-)?(?:pizza|burger|cheeseburger|hamburger|sandwich|omelet|burrito|taco|curry|chili|lasagna|stew|steak|salmon|fish|cod|tilapia|shrimp|chicken|turkey|beef|pork|ham|lamb|sausage|kielbasa|chorizo|meatball|meatloaf|rib|brisket|tofu|tempeh|falafel|pasta|spaghetti|penne|ravioli|mein|ramen|pho|bowl|fry|quesadilla|enchilada|gyro|kebab|kofta|wing|tender|nugget|bulgogi)s?$/iu;
const STAPLE_WORD = /^(?:yogurt|oatmeal|oats|cereal|grits|parfait|porridge|congee|pancake|waffle|bagel|toast)s?$/i;
// Words kept in front of a main's core word when its name is shortened: "Fried Chicken".
const METHOD_WORD = /^(?:\p{L}+-)?(?:grilled|fried|roasted|baked|braised|smoked|blackened|pulled|jerk|bbq|butter|french|stir|lo)$/iu;
const SIDE = /\b(?:salad|rice|pilaf|potato(?:es)?|fries|tots|noodles|rolls?|bread|biscuits?|cornbread|corn|beans|broccoli|carrots|vegetables|veggies|asparagus|cauliflower|zucchini|squash|brussels sprouts|couscous|quinoa|plantains?|mac(?:aroni)? (?:and|&) cheese|coleslaw|slaw)\b/i;
const HEAD = /\s+(?:with|in|on|and|&)\s+/i;

const ALIASES: ReadonlyMap<string, string> = new Map([
  ["grilled chicken breast", "Grilled Chicken"],
  ["rice pilaf", "Rice"],
  ["shredded iceberg lettuce", "Iceberg Lettuce"],
]);

const PRIORITIES: ReadonlyMap<string, number> = new Map([
  ["feta", 16], ["spinach", 15], ["olives", 14], ["mushrooms", 13], ["mushroom", 13],
  ["cheddar", 12], ["rice", 11], ["tofu", 12], ["kimchi", 9],
  ["broccoli", 8], ["tomato", 7], ["cucumber", 6], ["onions", 5], ["peppers", 5],
  ["roll", -1], ["butter", -2], ["vinaigrette", -3],
]);

const STATION_RULES = new Map([
  ["salad bar", { base: "Salad", meal: null, anchor: GREENS }],
  ["omelet bar", { base: "Omelet", meal: "breakfast", anchor: /^(?:(?:whole|scrambled|liquid) )?eggs?(?: whites?)?$/i }],
]);

type Role = "main" | "staple" | "side" | "greens" | "other" | "condiment" | "add-in";
type Item = PlateDish & { key: string; label: string; role: Role; priority: number };

const RANK: Record<Role, number> = { main: 0, staple: 1, side: 2, greens: 3, other: 3, condiment: 4, "add-in": 4 };

function displayName(name: string) {
  return name.replace(/(^|[\s\-])\p{Ll}/gu, (letter) => letter.toUpperCase());
}

function roleOf(key: string): Role {
  const head = key.split(HEAD)[0];
  if (CONDIMENT.test(head)) return "condiment";
  if (ADD_IN.test(head)) return "add-in";
  if (GREENS.test(key)) return "greens";
  if (PREPPED.test(key)) return "other";
  const words = key.split(" ");
  if (words.some((word) => MAIN_WORD.test(word))) return "main";
  if (words.some((word) => STAPLE_WORD.test(word))) return "staple";
  if (SIDE.test(key)) return "side";
  return "other";
}

function normalize(dish: PlateDish): Item {
  const name = dish.name.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").normalize("NFC").trim();
  const key = name.toLowerCase();
  const label = ALIASES.get(key) ?? displayName(name);
  return { ...dish, name, key, label, role: roleOf(key), priority: PRIORITIES.get(label.toLowerCase()) ?? 0 };
}

function compare(a: Item, b: Item) {
  return RANK[a.role] - RANK[b.role] || b.priority - a.priority ||
    a.key.localeCompare(b.key, "en") || a.id - b.id;
}

const headliner = ({ role }: Item) => role === "main" || role === "staple";
const unnamed = ({ role }: Item) => role === "condiment" || role === "add-in";

function join(labels: string[]) {
  if (labels.length === 1) return labels[0];
  return labels.slice(0, -1).join(", ") + " & " + labels.at(-1);
}

function compactName(item: Item) {
  const type = item.label.match(DISH_TYPE)?.[0];
  if (!type) return "";
  const qualifiers = [...new Set(item.name.match(QUALIFIER) ?? [])];
  return displayName([...qualifiers, type].join(" "));
}

/** A main or staple cut to its core: "Chili Crisp Honey Fried Chicken" → "Fried Chicken". */
function shortName(item: Item) {
  if (!headliner(item)) return item.label;
  const words = item.label.split(HEAD)[0].split(" ");
  let start = words.length - 1;
  while (start >= 0 && !MAIN_WORD.test(words[start]) && !STAPLE_WORD.test(words[start])) start--;
  if (start < 0) return item.label;
  while (start > 0 && (METHOD_WORD.test(words[start - 1]) || MAIN_WORD.test(words[start - 1]))) start--;
  return words.slice(start).join(" ");
}

/** How a dish is named in a title: staples always by their core word ("Yogurt", "Bagel"). */
function titleName(item: Item) {
  return item.role === "staple" ? shortName(item) : item.label;
}

function fits(label: string) {
  return label.length > 0 && label.length <= MAX_LENGTH;
}

function uniqueByKey(items: Item[]) {
  return [...new Map(items.map((item) => [item.key, item])).values()];
}

/** "Feta & Olive Salad" from up to two named details, or undefined if none fit. */
function compositeLabel(details: Item[], base: string) {
  return [2, 1].filter((count) => details.length >= count)
    .map((count) => join(details.slice(0, count).map((item) => item.key === "olives" ? "Olive" : item.label)) + " " + base)
    .find(fits);
}

/**
 * The plate's headliners (mains, then staples like yogurt or oatmeal) lead:
 * one is paired with its side ("Grilled Chicken with Rice") or a salad, two or
 * three are listed (staples always by their core word, "Yogurt"), the longest shortened to their core words if needed.
 * A plate with none lists its top three items. Condiments and add-ins are never
 * named while anything else is.
 */
export function plateTitle(dishes: readonly PlateDish[], meal: string | null = null) {
  const selections = dishes.map(normalize).filter(({ name }) => name).sort(compare);
  const stations = new Map<string, Item[]>();
  for (const item of selections) {
    if (!item.source) continue;
    const key = JSON.stringify([item.source.tab, item.source.station]);
    const group = stations.get(key) ?? [];
    group.push(item);
    stations.set(key, group);
  }

  const grouped = new Set<Item>();
  const composites: string[] = [];
  for (const group of stations.values()) {
    const station = group[0].source!.station.toLowerCase();
    const rule = STATION_RULES.get(station);
    if (!rule || (rule.meal !== null && rule.meal !== meal) || group.some(({ role }) => role === "main")) continue;
    const anchors = group.filter(({ key }) => rule.anchor.test(key));
    // Keep explicit qualifiers in view rather than concealing them in a generic base.
    if (!anchors.length || anchors.some(({ name }) => name.match(QUALIFIER))) continue;
    const details = uniqueByKey(group.filter((item) => !rule.anchor.test(item.key) && !unnamed(item)));
    const label = compositeLabel(details, rule.base);
    if (label) {
      composites.push(label);
      group.forEach((item) => grouped.add(item));
    }
  }

  const remaining = uniqueByKey(selections.filter((item) => !grouped.has(item)));
  const named = remaining.some((item) => !unnamed(item)) ? remaining.filter((item) => !unnamed(item)) : remaining;
  const headliners = named.filter(headliner);

  if (headliners.length === 1) {
    const [lead] = headliners;
    const side = named.find((item) => item.role === "side" && item.priority >= 0);
    const extra = side?.label ?? (!composites.length && named.some(({ role }) => role === "greens") ? "Salad" : null);
    if (extra) {
      const joiner = side ? " with " : " & ";
      const title = [titleName(lead), shortName(lead)].map((name) => name + joiner + extra).find(fits);
      if (title) return title;
    }
  }

  const ordered = headliners.length + composites.length >= 2
    ? headliners
    : [...headliners, ...named.filter((item) => !headliner(item))];
  const render = (labels: string[]) => composites.length ? labels.join(" · ") : join(labels);
  const pieces = [...composites.map((label) => ({ label, short: label })), ...ordered.map((item) => ({
    label: fits(titleName(item)) ? titleName(item) : compactName(item),
    short: shortName(item),
  }))].filter(({ label }) => label).slice(0, 3);
  // Shorten the longest names first, only as far as needed; then drop from the end.
  for (let count = pieces.length; count > 0; count--) {
    const labels = pieces.slice(0, count).map(({ label }) => label);
    const byLength = labels.map((_, index) => index).sort((a, b) => labels[b].length - labels[a].length);
    for (let shortened = 0; shortened <= count; shortened++) {
      const title = render([...new Set(labels)]);
      if (fits(title)) return title;
      const index = byLength[shortened];
      if (index !== undefined && fits(pieces[index].short)) labels[index] = pieces[index].short;
    }
  }
  return DEFAULT_TITLE;
}

/**
 * Whether the title already names every dish on the plate, so a list of
 * them would only repeat it (a one-dish plate titled with that dish).
 */
export function titleNamesEvery(dishes: readonly PlateDish[], title: string) {
  const shown = title.toLowerCase();
  return dishes.map(normalize).every(({ key, label }) =>
    !key || shown.includes(label.toLowerCase()) || (key === "olives" && shown.includes("olive")),
  );
}
