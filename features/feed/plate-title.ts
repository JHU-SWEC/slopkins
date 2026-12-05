export type PlateDish = {
  id: number;
  name: string;
  source?: { tab: string; station: string } | null;
};

const MAX_LENGTH = 50;
const DEFAULT_TITLE = "Dining Hall Plate";
const QUALIFIER = /\b(?:vegan|vegetarian|halal|kosher|spicy|gluten[- ]free|dairy[- ]free|low[- ]sodium)\b/gi;
const DISH_TYPE = /\b(?:lasagna|pizza|burger|sandwich|omelet|salad|burrito|tacos?|curry|chili|soup|pasta|wrap|waffles?|bagels?)\b/i;
const MAIN = /\b(?:pizza|burger|sandwich|omelet|salad|burrito|tacos?|curry|chili|lasagna|steak|salmon|grilled chicken|fried chicken|roast chicken|butter chicken|beef bulgogi)\b/i;
const SIDE = /^(?:rice(?: pilaf)?|broccoli|side salad|dinner roll|roasted potatoes)$/i;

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
  ["salad bar", { base: "Salad", meal: null, anchor: /^(?:spinach|arugula|mixed greens|romaine(?: lettuce)?|(?:iceberg )?lettuce)$/i }],
  ["omelet bar", { base: "Omelet", meal: "breakfast", anchor: /^(?:(?:whole|scrambled|liquid) )?eggs?(?: whites?)?$/i }],
]);

type Item = PlateDish & { key: string; label: string; main: boolean; side: boolean; priority: number };

function displayName(name: string) {
  return name.replace(/(^|[\s\-])\p{Ll}/gu, (letter) => letter.toUpperCase());
}

function normalize(dish: PlateDish): Item {
  const name = dish.name.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").normalize("NFC").trim();
  const key = name.toLowerCase();
  const label = ALIASES.get(key) ?? displayName(name);
  const main = MAIN.test(key) && !SIDE.test(key);
  return { ...dish, name, key, label, main, side: SIDE.test(key), priority: PRIORITIES.get(label.toLowerCase()) ?? 0 };
}

function compare(a: Item, b: Item) {
  return Number(b.main) - Number(a.main) || b.priority - a.priority ||
    a.key.localeCompare(b.key, "en") || a.id - b.id;
}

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

function fit(labels: string[], hasComposite: boolean) {
  for (let count = labels.length; count > 0; count--) {
    const visible = labels.slice(0, count);
    const title = hasComposite ? visible.join(" · ") : join(visible);
    if (title.length <= MAX_LENGTH) return title;
  }
  return "";
}

/** Only verified per-dish source metadata can supply a station recipe. */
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
    if (!rule || (rule.meal !== null && rule.meal !== meal) || group.some(({ main }) => main)) continue;
    const anchors = group.filter(({ key }) => rule.anchor.test(key));
    // Keep explicit qualifiers in view rather than concealing them in a generic base.
    if (!anchors.length || anchors.some(({ name }) => name.match(QUALIFIER))) continue;
    const details = [...new Map(group.filter(({ key }) =>
      !rule.anchor.test(key) && !/\b(?:dressing|syrup|vinaigrette|sauce|butter)\b/i.test(key),
    ).map((item) => [item.key, item])).values()].slice(0, 2);
    const label = [2, 1].filter((count) => details.length >= count)
      .map((count) => join(details.slice(0, count).map((item) => item.key === "olives" ? "Olive" : item.label)) + " " + rule.base)
      .find((title) => title.length <= MAX_LENGTH);
    if (label) {
      composites.push(label);
      group.forEach((item) => grouped.add(item));
    }
  }

  const remaining = [...new Map(selections.filter((item) => !grouped.has(item)).map((item) => [item.key, item])).values()].sort(compare);
  const mains = remaining.filter(({ main }) => main);
  if (!composites.length && mains.length === 1 && !/\bsalad\b/i.test(mains[0].key)) {
    const side = remaining.find((item) => item.side && item.priority >= 0);
    const paired = side && `${mains[0].label} with ${side.label}`;
    if (paired && paired.length <= MAX_LENGTH) return paired;
  }

  const ordered = mains.length + composites.length >= 2
    ? mains
    : [...mains, ...remaining.filter(({ main }) => !main)];
  const labels = [...composites, ...ordered.map((item) => item.label.length <= MAX_LENGTH ? item.label : compactName(item))]
    .filter((label) => label.length > 0 && label.length <= MAX_LENGTH);
  return fit([...new Set(labels)].slice(0, 3), composites.length > 0) || DEFAULT_TITLE;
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
