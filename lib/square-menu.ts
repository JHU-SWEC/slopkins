// Parsing the BLC cafe's menu (Daily Grind, Brody Learning Commons) from its Square
// Online store, blccafe.com, into the same dishes as Nutrislice halls. Pure and
// Node-safe; lib/menus.ts does the cached fetching for the app.
//
// The endpoint is the public storefront API the cafe's own site calls. It isn't
// documented, so it may change: a failed fetch or parse only empties this hall.
import { createHash } from "node:crypto";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import type { FullDish, Nutrition } from "@slopkins/core/menu-types";

const STORE = "https://cdn5.editmysite.com/app/store/api/v28/editor/users/131955431/sites/622901233451170084";
const PER_PAGE = 100; // Square's maximum

/** One page of the cafe's visible products. */
export function squareProductsUrl(page: number) {
  return `${STORE}/products?per_page=${PER_PAGE}&page=${page}&include=categories&visibilities[]=visible`;
}

/**
 * Square category id -> the hall's tab (packages/core/src/halls.ts) and the station heading
 * inside it. Keyed by id so renames on Square (the bakery is "Bakey") don't
 * move dishes. Products in a category not listed here land in Snacks under
 * their Square category name.
 */
const CATEGORIES: Record<string, { tab: string; station: string }> = {
  "3MCHRBXMGRH3BBRURFBBKQBU": { tab: "blc-food", station: "Food" }, // Breakfast / Lunch
  H3EWJCB2SZIWPJQU67CA4GGI: { tab: "blc-food", station: "Food" }, // Items (salad, wrap)
  BL5UNC6PS3XLQCLMYZJILAER: { tab: "blc-drinks", station: "Espresso" },
  SQEZOBVP4ICM2IWU5FT7VNKX: { tab: "blc-drinks", station: "Coffee & Tea" }, // Non Espresso Drinks
  ZGZW7VQMVIE53J6VGE47PUN4: { tab: "blc-drinks", station: "Frozen & Blended" },
  "5JQ2P2HRAOPNDNIXB67AXIB5": { tab: "blc-snacks", station: "Bakery" }, // "Bakey"
  XSM6METWAFUHBLBDO6SHKG6E: { tab: "blc-snacks", station: "Snacks" },
  FUBDFOI6VBB6YG4I7ZE7U5OA: { tab: "blc-snacks", station: "Bottled Drinks" },
};
const OTHER_TAB = "blc-snacks";

/**
 * Products that Square sells as one item but that are really several dishes,
 * listed only in the description (with typos, so it isn't parsed). Keyed by
 * Square product id; update by hand if the cafe changes the kinds.
 */
const KINDS: Record<string, string[]> = {
  // "Breakfast - Egg Sandwich"
  "54UCY4BR7LJJO67VZJNETBFC": [
    "Egg & Cheese",
    "Bacon Egg & Cheese",
    "Sausage Egg & Cheese",
    "Steak Egg & Cheese",
    "Ham Egg & Cheese",
    "Turkey Egg & Cheese",
  ],
};

/** Products whose description lists toppings to choose from, not ingredients. */
const TOPPINGS = new Set(["FEJ45XO46Z24FKWYCPSXYZDQ"]); // Bagel

// Only the Square fields we use.
export type SquareProductsPage = {
  data?: {
    id?: string;
    name?: string | null;
    short_description?: string | null;
    badges?: { out_of_stock?: boolean } | null;
    price?: { low_formatted?: string | null; high_formatted?: string | null } | null;
    categories?: { data?: { site_category_id?: string; name?: string | null }[] } | null;
  }[];
  meta?: { pagination?: { total_pages?: number } };
};

const NO_NUTRITION: Nutrition = {
  calories: null, fat: null, saturatedFat: null, transFat: null, cholesterol: null, sodium: null, carbs: null,
  fiber: null, sugar: null, addedSugar: null, protein: null, vitaminD: null, calcium: null, iron: null, potassium: null,
};

/**
 * A Square product id as a dish id. Dishes are keyed by numeric Nutrislice
 * food ids (dishes.nutrislice_food_id), which are positive, so cafe products
 * get a stable negative number from a hash of their Square id.
 */
function squareFoodId(productId: string): number {
  const hex = createHash("sha256").update(`square:${productId}`).digest("hex").slice(0, 12); // 48 bits
  return -(parseInt(hex, 16) + 1);
}

/** Every visible, in-stock product as a dish, grouped by tab slug in station order. */
export function parseSquareProducts(pages: SquareProductsPage[]): Map<string, FullDish[]> {
  const order = [...new Set(Object.values(CATEGORIES).map((c) => c.station))];
  const tabs = new Map<string, FullDish[]>();
  for (const product of pages.flatMap((page) => page.data ?? [])) {
    const name = product.name
      ?.replace(/\s*\$\s*\d+(\.\d+)?\s*$/, "") // "Wrap $ 7.50"
      .replace(/^breakfast\s*[-–—:]\s*/i, "") // "Breakfast - Egg Sandwich"
      .trim();
    if (!product.id || !name || product.badges?.out_of_stock) continue;
    const category = product.categories?.data?.[0];
    const place = (category?.site_category_id && CATEGORIES[category.site_category_id]) || {
      tab: OTHER_TAB,
      station: category?.name?.trim() || "More",
    };
    const dishes = tabs.get(place.tab) ?? [];
    const dish: FullDish = {
      id: squareFoodId(product.id),
      name,
      station: place.station,
      calories: null,
      nutrition: NO_NUTRITION,
      servingSize: null,
      servingGrams: null,
      tags: [],
      // Everything here is ordered on its own, not a side, so all of it can be a top pick.
      isMain: true,
      ingredients: plainText(product.short_description),
      ...priceOf(product.price),
    };
    const kinds = KINDS[product.id];
    if (kinds) {
      // Each kind is its own dish, with an id of its own; the description only listed the kinds.
      for (const kind of kinds) {
        dishes.push({ ...dish, id: squareFoodId(`${product.id}:${kind}`), name: kind, ingredients: null });
      }
    } else {
      if (TOPPINGS.has(product.id)) dish.ingredientsLabel = "Toppings";
      dishes.push(dish);
    }
    tabs.set(place.tab, dishes);
  }
  const rank = (station: string) => (order.includes(station) ? order.indexOf(station) : order.length);
  for (const dishes of tabs.values()) dishes.sort((a, b) => rank(a.station) - rank(b.station));
  return tabs;
}

/**
 * The listed price, or a range across sizes: "$2.50", "$3.50–$4.75". Nothing
 * when Square has none (it sends null, not "$0.00").
 */
function priceOf(price: { low_formatted?: string | null; high_formatted?: string | null } | null | undefined) {
  const low = price?.low_formatted;
  const high = price?.high_formatted;
  if (!low) return {};
  return { price: high && high !== low ? `${low}–${high}` : low };
}

const HIDDEN_DESCRIPTION_TAGS = new Set(["script", "style", "template", "noscript"]);
const DESCRIPTION_BREAKS = new Set(["br", "div", "li", "p"]);

/** Extract text from Square's HTML for display as a React text node. */
function plainText(html: string | null | undefined): string | null {
  if (!html) return null;
  const nodes: (DefaultTreeAdapterTypes.ChildNode | "space")[] = parseFragment(html).childNodes.slice().reverse();
  const parts: string[] = [];
  while (nodes.length > 0) {
    const node = nodes.pop()!;
    if (node === "space") {
      parts.push(" ");
    } else if ("value" in node) {
      parts.push(node.value);
    } else if ("tagName" in node && !HIDDEN_DESCRIPTION_TAGS.has(node.tagName)) {
      if (DESCRIPTION_BREAKS.has(node.tagName)) {
        parts.push(" ");
        nodes.push("space");
      }
      for (let i = node.childNodes.length - 1; i >= 0; i--) nodes.push(node.childNodes[i]);
    }
  }
  const text = parts.join("").replace(/\s+/g, " ").trim();
  return text || null;
}
