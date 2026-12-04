// Step 1 of the plate-scan retraining pipeline (README.md here): turns logged
// meals with photos into a labeled dataset for train.py.
//
//   npx tsx scripts/plate-scan/train/export-dataset.ts [--out <dir>]
//     Writes config.json and manifest.json to <dir>
//     (default scripts/plate-scan-data/train, gitignored). Needs
//     NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY: it reads every user's
//     meals, so it runs only in CI or on a maintainer's machine.
//   npx tsx scripts/plate-scan/train/export-dataset.ts --config-only [--out <dir>]
//     Only config.json (model tags, prompts, station vectors), for embed_tuned.py.
//
// Each photo is labeled with the dishes logged with it, and comes with that
// tab's candidates as the app builds them (candidates.ts), so training and
// testing see the same choices a phone does. Photos go through the phone's own
// image encoder (crops.ts geometry, Transformers.js, q4 weights) and only
// their vectors are written: no photo is stored, and train.py never sees an
// image, so its features match phones exactly (Python's resizing drifts to
// about 0.93 cosine).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { weekStart } from "@/lib/dates";
import type { MenuDish } from "@/lib/menu-parse";
import { dishCandidates, stationCandidates } from "@/features/plate-scan/candidates";
import { MODEL, TUNED_MODEL, VISION_DTYPE } from "@/features/plate-scan/model";
import { isComposite, SKIP_STATIONS, type Meal } from "@/features/plate-scan/names";
import { dishPrompts, PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { DEFAULT_PRIOR_MAIN, LOGIT_SCALE } from "@/features/plate-scan/score";
import stationsFile from "@/features/plate-scan/stations.json";
import { imageEncoder } from "../clip";
import { cropImages } from "../crop-photo";
import { fetchWeek, findMenu, type MenuDay } from "../menus";

const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const OUT = outFlag >= 0 ? args[outFlag + 1] : "scripts/plate-scan-data/train";

type Candidate = { key: string; kind: "dish" | "station"; label: string; isMain: boolean };
export type ManifestPhoto = {
  mealId: number;
  createdAt: string;
  hall: string;
  meal: Meal;
  date: string;
  /** Unit vectors of the photo's crops from the phone's image encoder, [crops][512]. */
  features: number[][];
  candidates: Candidate[];
  positives: string[]; // candidate keys
};

async function main() {
  await mkdir(OUT, { recursive: true });
  await writeConfig();
  if (args.includes("--config-only")) return;

  const supabase = adminClient();
  const meals = await fetchMeals(supabase);
  console.log(`${meals.length} meals with photos`);

  const encode = await imageEncoder(VISION_DTYPE);
  const photos: ManifestPhoto[] = [];
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);

  for (const meal of meals) {
    const hall = meal.dining_halls?.slug;
    const menu = hall && meal.meal ? findMenu(hall, meal.meal) : undefined;
    if (!menu) {
      skip("no meal tab (Levering)");
      continue;
    }
    const day = await menuDay(menu, meal.eaten_on);
    if (!day || day.dishes.length === 0) {
      skip("menu no longer on Nutrislice");
      continue;
    }
    const labeled = label(day.dishes, menu.meal, meal.meal_dishes.flatMap((md) => (md.dishes ? [md.dishes.nutrislice_food_id] : [])));
    if (labeled.positives.length === 0) {
      skip("nothing the scanner could suggest");
      continue;
    }

    const { data, error } = await supabase.storage.from("meal-photos").download(meal.photo_path!);
    if (error || !data) {
      skip("photo download failed");
      continue;
    }
    const vectors = await encode(await cropImages(Buffer.from(await data.arrayBuffer())));
    photos.push({
      mealId: meal.id,
      createdAt: meal.created_at,
      hall: menu.hall,
      meal: menu.meal,
      date: meal.eaten_on,
      features: vectors.map((v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5)),
      ...labeled,
    });
  }

  photos.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  await writeFile(path.join(OUT, "manifest.json"), JSON.stringify({ exportedAt: new Date().toISOString(), photos }));
  console.log(`Wrote ${photos.length} labeled photos to ${OUT}`);
  for (const [reason, n] of Object.entries(skipped)) console.log(`  skipped ${n}: ${reason}`);
}

/** Everything train.py and embed_tuned.py need to match the app. */
async function writeConfig() {
  if (stationsFile.model !== MODEL || stationsFile.promptVersion !== PROMPT_VERSION) {
    throw new Error("stations.json is out of date; run: npx tsx scripts/embed-dishes.ts --stations");
  }
  const config = {
    model: MODEL,
    tunedModel: TUNED_MODEL,
    promptVersion: PROMPT_VERSION,
    templates: dishPrompts("{name}"),
    logitScale: LOGIT_SCALE,
    priorMain: DEFAULT_PRIOR_MAIN,
    stations: stationsFile.stations,
  };
  await writeFile(path.join(OUT, "config.json"), JSON.stringify(config));
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.");
    process.exit(1);
  }
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

// Meals whose post and photo are both still up.
async function fetchMeals(supabase: ReturnType<typeof adminClient>) {
  const select = "id, created_at, eaten_on, meal, photo_path, dining_halls(slug), meal_dishes(dishes(nutrislice_food_id))";
  const meals = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("meals")
      .select(select)
      .not("photo_path", "is", null)
      .is("deleted_at", null)
      .is("photo_deleted_at", null)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Reading meals failed: ${error.message}`);
    meals.push(...data);
    if (data.length < 1000) return meals;
  }
}

const weeks = new Map<string, Promise<MenuDay[]>>();

/** One day of a menu, through a per-week cache. Old weeks may be gone from Nutrislice. */
async function menuDay(menu: NonNullable<ReturnType<typeof findMenu>>, date: string) {
  const key = `${menu.menuTypeSlug}:${weekStart(date)}`;
  if (!weeks.has(key)) weeks.set(key, fetchWeek(menu, date).catch(() => []));
  return (await weeks.get(key)!).find((day) => day.date === date);
}

/**
 * The tab's candidates and which of them the logged dishes are. Same rules as
 * the eval script: a dish counts where the scanner can suggest it, a
 * build-your-own item counts as its station, and condiments are left out
 * (the scanner never suggests them, so they'd only teach noise).
 */
function label(dishes: MenuDish[], meal: Meal, loggedIds: number[]) {
  const dishCands = dishCandidates(dishes, meal);
  const candidates: Candidate[] = [
    ...stationCandidates(dishes, meal).map((c) => ({ key: `station:${c.station}`, kind: "station" as const, label: c.label, isMain: true })),
    ...dishCands.map((c) => ({ key: `dish:${c.ids[0]}`, kind: "dish" as const, label: c.label, isMain: c.isMain })),
  ];
  const positives = new Set<string>();
  for (const id of loggedIds) {
    const asDish = dishCands.find((c) => c.ids.includes(id));
    const atBar = dishes.find((d) => d.id === id && isComposite(d.station, meal) && !SKIP_STATIONS.has(d.station));
    if (asDish) positives.add(`dish:${asDish.ids[0]}`);
    else if (atBar) positives.add(`station:${atBar.station}`);
  }
  // A station with no stored prompt vector can't be scored; drop it from both lists.
  const known = (c: Candidate) => c.kind === "dish" || c.label in stationsFile.stations;
  return {
    candidates: candidates.filter(known),
    positives: [...positives].filter((key) => candidates.some((c) => c.key === key && known(c))),
  };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
