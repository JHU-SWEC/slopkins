import type { Database } from "./database.types";

type MealType = Database["public"]["Enums"]["meal_type"];

// One tab on a hall's menu page: a meal, or a Levering kitchen (meal is null).
// Slugs are Nutrislice's; list them all at
// https://hopkinsdining.api.nutrislice.com/menu/api/schools/
export type HallMenu = {
  label: string;
  meal: MealType | null;
  menuTypeSlug: string;
};

// The JHU dining halls, plus the BLC cafe (Daily Grind, in Brody Learning Commons)
// and the student center's food stalls. `source` says where the menu comes from:
// Nutrislice (dated menus), the cafe's Square Online store (one fixed menu; see
// lib/square-menu.ts), or menus copied by hand from Transact (lib/stuce-menu.ts).
export const halls = [
  {
    slug: "ffc",
    source: "nutrislice",
    name: "FFC",
    schoolSlug: "hopkins-cafe",
    menus: [
      { label: "Breakfast", meal: "breakfast", menuTypeSlug: "hopkins-cafe-breakfast" },
      { label: "Lunch", meal: "lunch", menuTypeSlug: "hopkins-cafe-lunch" },
      { label: "Dinner", meal: "dinner", menuTypeSlug: "hopkins-cafe-dinner" },
    ],
  },
  {
    slug: "nolans",
    source: "nutrislice",
    name: "Nolan's",
    schoolSlug: "nolans-on-33rd",
    menus: [
      { label: "Breakfast", meal: "breakfast", menuTypeSlug: "nolans-breakfast" },
      // Nutrislice really calls Nolan's lunch "dinner-2".
      { label: "Lunch", meal: "lunch", menuTypeSlug: "nolans-dinner-2" },
      { label: "Dinner", meal: "dinner", menuTypeSlug: "nolans-dinner" },
    ],
  },
  {
    slug: "levering",
    source: "nutrislice",
    name: "Levering",
    schoolSlug: "site-1",
    menus: [
      { label: "Taco Kitchen", meal: null, menuTypeSlug: "butterfly" },
      { label: "Mosaic Global Kitchen", meal: null, menuTypeSlug: "mosaic-global-kitchen" },
      { label: "Red Lantern Kitchen", meal: null, menuTypeSlug: "red-lantern-kitchen" },
      { label: "Tossed Kitchen", meal: null, menuTypeSlug: "tossed-kitchen" },
    ],
  },
  {
    slug: "blc",
    source: "square",
    name: "BLC",
    // Not a Nutrislice school: just the key for this hall's nutrislice_menus rows.
    schoolSlug: "square-blccafe",
    menus: [
      { label: "Food", meal: null, menuTypeSlug: "blc-food" },
      { label: "Drinks", meal: null, menuTypeSlug: "blc-drinks" },
      { label: "Snacks", meal: null, menuTypeSlug: "blc-snacks" },
    ],
  },
  {
    // The Bloomberg Student Center: one tab per stall, each with its own hours
    // (packages/core/src/hours.ts).
    slug: "stuce",
    source: "transact",
    name: "Student Center",
    schoolSlug: "transact-bsc",
    menus: [
      { label: "Connie's", meal: null, menuTypeSlug: "bsc-connies" },
      { label: "Lucky Danger", meal: null, menuTypeSlug: "bsc-lucky-danger" },
      { label: "Mo's Place", meal: null, menuTypeSlug: "bsc-mos-place" },
      { label: "Bento Sushi", meal: null, menuTypeSlug: "bsc-bento-sushi" },
      { label: "Koshary", meal: null, menuTypeSlug: "bsc-koshary" },
      { label: "Kitsch", meal: null, menuTypeSlug: "bsc-kitsch" },
      { label: "Any Day Now", meal: null, menuTypeSlug: "bsc-any-day-now" },
    ],
  },
] as const satisfies readonly {
  slug: string;
  source: "nutrislice" | "square" | "transact";
  name: string;
  schoolSlug: string;
  menus: readonly HallMenu[];
}[];

export type Hall = (typeof halls)[number];
export type HallSlug = Hall["slug"];

export function getHall(slug: string): Hall | undefined {
  return halls.find((hall) => hall.slug === slug);
}

/**
 * A station's name as shown. Nutrislice keeps some breakfast station names all
 * day: the Omelet Bar serves lo mein or pasta bowls at lunch and dinner. Display
 * only; everything else (scan, plate titles, saved sources) keeps Nutrislice's name.
 */
export function stationLabel(station: string, meal: MealType | null): string {
  if (station === "Omelet Bar" && (meal === "lunch" || meal === "dinner")) return "Made to Order";
  return station;
}

/**
 * Where a meal was, as posts and plates say it: the hall's name, with the
 * stall first at the student center ("Mo's Place, Student Center", "Connie's & Lucky
 * Danger, Student Center"). `tabs` are the menuTypeSlugs the plate's dishes came from
 * (meals.plate_title_sources; see sourceTabs). No stall known: just the hall.
 */
export function placeName(
  slug: string | null | undefined,
  tabs: Iterable<string | null | undefined> = [],
  fallback = "A dining hall",
): string {
  const hall = slug ? getHall(slug) : undefined;
  if (!hall) return fallback;
  if (hall.source !== "transact") return hall.name;
  const picked = new Set(tabs);
  const stalls = hall.menus.filter((menu) => picked.has(menu.menuTypeSlug)).map((menu) => menu.label);
  return stalls.length ? `${stalls.join(" & ")}, ${hall.name}` : hall.name;
}

/** The tabs a meal's dishes came from, from its plate_title_sources ({ dish id: { tab, station } }). */
export function sourceTabs(sources: unknown): string[] {
  if (!sources || typeof sources !== "object") return [];
  return [
    ...new Set(
      Object.values(sources).flatMap((source: unknown) =>
        source && typeof source === "object" && typeof (source as { tab?: unknown }).tab === "string"
          ? [(source as { tab: string }).tab]
          : [],
      ),
    ),
  ];
}
