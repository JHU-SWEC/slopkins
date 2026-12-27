// Step 1 of the plate-scan retraining pipeline (README.md here): turns logged
// meals into a labeled dataset for train.py.
//
//   npx tsx scripts/plate-scan/train/export-dataset.ts [--out <dir>]
//     Writes config.json and manifest.json to <dir>
//     (default scripts/plate-scan-data/train, gitignored). Needs
//     NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY: it reads every user's
//     meals, so it runs only in CI or on a maintainer's machine.
//   npx tsx scripts/plate-scan/train/export-dataset.ts --config-only [--out <dir>]
//     Only config.json (model tags, prompts, station vectors), for embed_tuned.py.
//
// One example per meal that's still up, labeled with the dishes logged with
// it, plus that tab's candidates as the app builds them (candidates.ts), so
// training sees the same choices a phone does. Its image vectors come from:
//   - the posted photo, cut into the phone's crops and run through the phone's
//     own encoder (q4, Transformers.js); or, without a photo,
//   - the scan that started the meal, if its owner shares scan data
//     (plate_scan_vectors: the two overview crops the phone computed).
// Only vectors are written: no photo is stored, and train.py never sees an image.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MenuDish } from "@/lib/menu-parse";
import { weekStart } from "@/lib/dates";
import { dishCandidates, stationCandidates } from "@/features/plate-scan/candidates";
import { decodeEmbedding } from "@/features/plate-scan/codec";
import { OVERVIEW_CROPS } from "@/features/plate-scan/crops";
import { CLIP_REVISION, MODEL, TEXT_VECTOR_CODEC, TUNED_MODEL, VISION_DTYPE } from "@/features/plate-scan/model";
import { isComposite, SKIP_STATIONS, type Meal } from "@/features/plate-scan/names";
import { dishPrompts, PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { DEFAULT_PRIOR_MAIN, LOGIT_SCALE } from "@/features/plate-scan/score";
import stationsFile from "@/features/plate-scan/stations.json";
import { imageEncoder } from "../clip";
import { cropImages } from "../crop-photo";
import { fetchWeek, findMenu, type MenuDay } from "../menus";
import { snapshotClient } from "../snapshot-client";

const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const OUT = outFlag >= 0 ? args[outFlag + 1] : "scripts/plate-scan-data/train";

type Client = ReturnType<typeof snapshotClient>;
type Candidate = { key: string; kind: "dish" | "station"; label: string; isMain: boolean };
export type Example = {
  mealId: number;
  createdAt: string;
  hall: string;
  meal: Meal;
  date: string;
  source: "photo" | "scan";
  /** Unit vectors of the crops, [crops][512], overview crops first (see config.overviewCrops). */
  features: number[][];
  candidates: Candidate[];
  positives: string[]; // candidate keys
};

async function main() {
  if (outFlag >= 0 && !OUT) throw new Error("--out requires a directory");
  await mkdir(OUT, { recursive: true });
  await writeConfig();
  if (args.includes("--config-only")) return;

  const supabase = snapshotClient();
  const scanVectors = await fetchScanVectors(supabase);
  const meals = await fetchMeals(supabase, [...scanVectors.keys()]);
  console.log(`${meals.length} meals with a photo or shared scan data`);

  let encode: Awaited<ReturnType<typeof imageEncoder>> | undefined;
  const examples: Example[] = [];
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);

  for (const meal of meals) {
    const hall = meal.dining_halls?.slug;
    const menu = hall && meal.meal ? findMenu(hall, meal.meal) : undefined;
    if (!menu) {
      skip("not a meal tab (BLC, Levering, Student Center)");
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

    let source: Example["source"] = "photo";
    let vectors: Float32Array[] | undefined;
    if (meal.photo_path && !meal.photo_deleted_at) {
      const { data, error } = await supabase.storage.from("meal-photos").download(meal.photo_path);
      if (!error && data) {
        encode ??= await imageEncoder(VISION_DTYPE);
        vectors = await encode(await cropImages(Buffer.from(await data.arrayBuffer())));
      }
    }
    if (!vectors && scanVectors.has(meal.id)) {
      source = "scan";
      vectors = scanVectors.get(meal.id);
    }
    if (!vectors) {
      skip("photo download failed");
      continue;
    }
    examples.push({
      mealId: meal.id,
      createdAt: meal.created_at,
      hall: menu.hall,
      meal: menu.meal,
      date: meal.eaten_on,
      source,
      features: vectors.map((v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5)),
      ...labeled,
    });
  }

  examples.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  await writeFile(path.join(OUT, "manifest.json"), JSON.stringify({ exportedAt: new Date().toISOString(), examples }));
  const photos = examples.filter((e) => e.source === "photo").length;
  console.log(`Wrote ${examples.length} labeled meals to ${OUT} (${photos} from photos, ${examples.length - photos} from scans)`);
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
    overviewCrops: OVERVIEW_CROPS,
    stations: stationsFile.stations,
  };
  await writeFile(path.join(OUT, "config.json"), JSON.stringify(config));
}

/**
 * Overview crop vectors of scans that became a saved meal, by meal id. Only
 * owners who share scan data have rows here; turning sharing off deletes them,
 * and scans expire after 90 days, so each run reads what's there now.
 */
async function fetchScanVectors(supabase: Client) {
  const links = await paged((from, to) => supabase.from("plate_scan_meals").select("meal_id, scan_uuid").order("meal_id").range(from, to));
  const mealOf = new Map(links.map((link) => [link.scan_uuid, link.meal_id]));
  const out = new Map<number, Float32Array[]>();
  const uuids = [...mealOf.keys()];
  for (let i = 0; i < uuids.length; i += 100) {
    const { data, error } = await supabase.from("plate_scan_vectors").select("scan_uuid, representation").in("scan_uuid", uuids.slice(i, i + 100));
    if (error) throw new Error(`Reading scan vectors failed: ${error.message}`);
    for (const row of data) {
      const crops = compatibleCrops(row.representation);
      if (crops) out.set(mealOf.get(row.scan_uuid)!, crops);
    }
  }
  return out;
}

/** The crops, if they came from the same image model and codec phones use now. */
function compatibleCrops(representation: unknown): Float32Array[] | null {
  const r = representation as { revision?: unknown; dtype?: unknown; codec?: unknown; crops?: unknown };
  if (r.revision !== CLIP_REVISION || r.dtype !== VISION_DTYPE || r.codec !== TEXT_VECTOR_CODEC || !Array.isArray(r.crops)) return null;
  const crops = r.crops.flatMap((crop: { embedding?: unknown; scale?: unknown }) =>
    typeof crop?.embedding === "string" && typeof crop.scale === "number" ? [decodeEmbedding(crop.embedding, crop.scale)] : []);
  return crops.length === r.crops.length && crops.length > 0 ? crops : null;
}

const MEAL_SELECT = "id, created_at, eaten_on, meal, photo_path, photo_deleted_at, dining_halls(slug), meal_dishes(dishes(nutrislice_food_id))";

/** Meals still up that have a photo, plus those with scan vectors. */
async function fetchMeals(supabase: Client, scanned: number[]) {
  const withPhoto = await paged((from, to) => supabase.from("meals").select(MEAL_SELECT)
    .not("photo_path", "is", null).is("photo_deleted_at", null).is("deleted_at", null)
    .not("dining_hall_id", "is", null) // text posts (no hall) aren't labeled plates
    .order("id").range(from, to));
  const seen = new Set(withPhoto.map((meal) => meal.id));
  const rest = scanned.filter((id) => !seen.has(id));
  const meals = [...withPhoto];
  for (let i = 0; i < rest.length; i += 100) {
    const { data, error } = await supabase.from("meals").select(MEAL_SELECT).in("id", rest.slice(i, i + 100)).is("deleted_at", null)
      .not("dining_hall_id", "is", null); // text posts, though a scan can't link to one
    if (error) throw new Error(`Reading meals failed: ${error.message}`);
    meals.push(...data);
  }
  return meals;
}

async function paged<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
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
