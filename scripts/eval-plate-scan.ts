// Offline go/no-go test for the plate scanner (docs/food-recognition-plan.md,
// "Go/no-go first"). Runs the same candidate and scoring code as phones on
// labeled plate photos, and compares it with the no-photo baseline.
//
//   npx tsx scripts/eval-plate-scan.ts              current scanner, grid and SLIC
//   npx tsx scripts/eval-plate-scan.ts --no-slic    fixed grid close-ups only
//   npx tsx scripts/eval-plate-scan.ts --slic-only  SLIC close-ups only
//   npx tsx scripts/eval-plate-scan.ts --timing     bypass cached vectors to measure crop and encoder time
//   npx tsx scripts/eval-plate-scan.ts --grid     also the exploratory grid (q8 too)
//
// Everything lives in scripts/plate-scan-data/ (gitignored; --data <dir> to change):
//   photos/            the plate photos
//   labels.json        { "IMG_0001.jpg": { "hall": "ffc", "meal": "lunch",
//                        "date": "2026-12-01", "items": [2004355, "Hamburger"] } }
//                      items are food ids (scripts/print-menu.ts) or exact dish names.
//   embed/             from: npx tsx scripts/embed-dishes.ts --out scripts/plate-scan-data/embed
//
// The baseline is what the menu page shows before launch, with no community
// scores yet: build-your-own stations, then the mains in menu order.
import { existsSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { MenuDish } from "@/lib/menu-parse";
import { buildCandidates, dishCandidates, unambiguousDishes, type Group } from "@/features/plate-scan/candidates";
import { decodeEmbedding } from "@/features/plate-scan/codec";
import { GRID_LAYOUT, OVERVIEW_CROPS, PAD_RGB, gridCrops, overviewCrops, LONG_SIDE } from "@/features/plate-scan/crops";
import { MODEL, VISION_DTYPE, type VisionDtype } from "@/features/plate-scan/model";
import { isComposite, normalizeName, SKIP_STATIONS, type Meal } from "@/features/plate-scan/names";
import { PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { suggest, toChip, type Chip } from "@/features/plate-scan/score";
import { SLIC_LAYOUT, slicCrops, slicSampleSize } from "@/features/plate-scan/slic";
import { imageEncoder } from "./plate-scan/clip";
import { findMenu, isCaptureId, matchesScanCapture, type CaptureDish, type ScanCapture } from "./plate-scan/menus";
import { dishVectorKey } from "./plate-scan/vector-key";

const dataFlag = process.argv.indexOf("--data");
const DATA = dataFlag >= 0 ? process.argv[dataFlag + 1] : "scripts/plate-scan-data";
const PRIMARY = { dtype: VISION_DTYPE, priorMain: Math.log(1.5), groupCos: 0.9 };
const PASS = { recall: 0.6, gain: 0.2, minPhotos: 25 };
const USE_SLIC = !process.argv.includes("--no-slic");
const USE_GRID = !process.argv.includes("--slic-only");
const MEASURE_TIME = process.argv.includes("--timing");
const DIAGNOSTIC = process.argv.includes("--all-local-vectors");
const BASE_LAYOUT = USE_GRID ? GRID_LAYOUT : "full-center-60";
const LAYOUT = USE_SLIC ? `${BASE_LAYOUT}-${SLIC_LAYOUT}` : BASE_LAYOUT;

type LegacyLabel = { hall: string; meal?: string; menuTypeSlug?: string; date: string; items: (number | string)[] };
type CaptureLabel = { captureId: string; items: { id: number; tab: string; name: string; station: string }[] };
type Label = LegacyLabel | CaptureLabel;
type Config = { dtype: VisionDtype; priorMain: number; groupCos: number };
type Unit = { key: string; kind: "dish" | "station"; id?: number; station?: string };
type Photo = {
  file: string;
  hall: string;
  meal: Meal | null;
  dishes: CaptureDish[];
  capture?: ScanCapture;
  units: Unit[];
  decision: boolean; // has a label among the dish candidates
  stationOnly: boolean; // the tab has no dish candidates
};

async function main() {
  if (!USE_SLIC && !USE_GRID) fail("Choose either --no-slic or --slic-only.");
  const grid = process.argv.includes("--grid");
  const labels = await readJson<Record<string, Label>>(path.join(DATA, "labels.json"), "labels.json");
  const embed = await readJson<{ model: string; promptVersion: number; items: Record<string, { embedding: string; scale: number }>;
    contentVectors?: Record<string, { embedding: string; scale: number }> }>(
    path.join(DATA, "embed", "embeddings.json"),
    "embed/ (run embed-dishes.ts --out first)",
  );
  if (embed.model !== MODEL || embed.promptVersion !== PROMPT_VERSION) {
    fail(`embed/ was made for ${embed.model} prompts v${embed.promptVersion}; re-run embed-dishes.ts --out`);
  }
  const embeddings = new Map(
    Object.entries(embed.items).map(([id, e]) => [Number(id), decodeEmbedding(e.embedding, e.scale)]),
  );
  const stationsFile = await readJson<{ stations: Record<string, number[]> }>(
    "features/plate-scan/stations.json",
    "stations.json (run embed-dishes.ts --stations)",
  );
  const stations = Object.fromEntries(
    Object.entries(stationsFile.stations).map(([name, v]) => [name, Float32Array.from(v)]),
  );

  const photos: Photo[] = [];
  for (const [file, label] of Object.entries(labels)) {
    if ("captureId" in label) {
      const captured = await toCapturedPhoto(file, label);
      if (captured) photos.push(captured);
    } else {
      photos.push(await toPhoto(file, label));
    }
  }
  const excluded = photos.filter((p) => p.stationOnly || p.units.length === 0);
  const counted = photos.filter((p) => !excluded.includes(p));
  console.log(
    `${photos.length} photos: ${counted.filter((p) => p.decision).length} decision, ` +
      `${counted.length} counted, ${excluded.length} excluded (station-only tab or nothing countable)`,
  );

  const configs: Config[] = [PRIMARY];
  if (grid) {
    for (const dtype of ["q4", "q8"] as const)
      for (const priorMain of [0, Math.log(1.5), Math.log(2)])
        for (const groupCos of [0.86, 0.9, 0.93])
          if (!(dtype === PRIMARY.dtype && priorMain === PRIMARY.priorMain && groupCos === PRIMARY.groupCos))
            configs.push({ dtype, priorMain, groupCos });
  }

  const results: string[] = [];
  for (const config of configs) {
    const crops = await photoVectors(counted, config.dtype);
    const rows = counted.map((photo) => {
      const available = photo.capture ? captureVectors(photo.capture, photo.dishes, embed.contentVectors ?? {}) : embeddings;
      const groups = buildCandidates(photo.dishes, photo.meal, available, stations, config);
      const scanner = recall(photo.units, suggest(groups, crops.get(photo.file)!, config));
      const base = recall(photo.units, photo.capture ? captureBaseline(photo.dishes) : baseline(groups, photo.dishes));
      return { photo, scanner, base };
    });
    const isPrimary = config === PRIMARY;
    const legacyRows = rows.filter(({ photo }) => !photo.capture);
    if (isPrimary) {
      if (legacyRows.length) printPrimary(legacyRows);
      printCaptured(rows.filter(({ photo }) => photo.capture));
    }
    if (legacyRows.length) results.push(summaryLine(config, legacyRows));
  }
  if (grid) {
    console.log("\nExploratory grid (decision photos; never decides pass/fail):");
    console.log("dtype  prior    group  photos  scanner  baseline  gain");
    results.forEach((line) => console.log(line));
  }
}

// ---------- labels and units ----------

async function toPhoto(file: string, label: LegacyLabel): Promise<Photo> {
  const menu = findMenu(label.hall, label.menuTypeSlug ?? label.meal ?? "");
  if (!menu) fail(`${file}: unknown hall/meal ${label.hall} ${label.menuTypeSlug ?? label.meal}`);
  const menuFile = path.join(DATA, "embed", "menus", menu.hall, menu.menuTypeSlug, `${label.date}.json`);
  const { dishes } = await readJson<{ dishes: MenuDish[] }>(menuFile, `${menuFile} (date outside embed/'s weeks?)`);
  if (!existsSync(path.join(DATA, "photos", file))) fail(`${file}: not in ${DATA}/photos`);

  const candidates = dishCandidates(dishes, menu.meal);
  const candidateIds = new Set(candidates.flatMap((c) => c.ids));
  const units = new Map<string, Unit>();
  let decision = false;
  for (const item of label.items) {
    const matches =
      typeof item === "number"
        ? dishes.filter((d) => d.id === item)
        : dishes.filter((d) => normalizeName(d.name) === normalizeName(item));
    if (matches.length === 0) fail(`${file}: "${item}" isn't on ${menu.hall} ${menu.meal} ${label.date}`);
    // A dish listed at several stations counts where the scanner can suggest it.
    const asDish = matches.find((d) => candidateIds.has(d.id));
    const atBar = matches.find((d) => isComposite(d.station, menu.meal));
    const counted = matches.find((d) => !SKIP_STATIONS.has(d.station));
    if (asDish) {
      decision = true;
      units.set(`dish:${asDish.id}`, { key: `dish:${asDish.id}`, kind: "dish", id: asDish.id });
    } else if (atBar) {
      units.set(`station:${atBar.station}`, { key: `station:${atBar.station}`, kind: "station", station: atBar.station });
    } else if (counted) {
      // A dropped condiment: counted, and always a miss.
      units.set(`dish:${counted.id}`, { key: `dish:${counted.id}`, kind: "dish", id: counted.id });
    }
  }
  return {
    file,
    hall: menu.hall,
    meal: menu.meal,
    dishes,
    units: [...units.values()],
    decision,
    stationOnly: candidates.length === 0,
  };
}

async function toCapturedPhoto(file: string, label: CaptureLabel): Promise<Photo | null> {
  if (!isCaptureId(label.captureId)) fail(`${file}: invalid capture ID`);
  const captureFile = path.join(DATA, "captures", `${label.captureId}.json`);
  const capture = await readJson<ScanCapture>(captureFile, `missing scanner capture ${label.captureId}`);
  if (!matchesScanCapture(capture, label.captureId) || capture.model !== MODEL || capture.promptVersion !== PROMPT_VERSION) {
    fail(`${file}: incompatible scanner capture`);
  }
  if (label.items.some((item) => typeof item.tab === "string" && item.tab !== capture.menuTypeSlug)) {
    console.warn(`${file}: excluded mixed-tab plate`);
    return null;
  }
  const conflicts = new Set(capture.ambiguousFoodIds);
  if (label.items.some((item) => item.tab !== capture.menuTypeSlug || conflicts.has(item.id) ||
        !capture.dishes.some((row) => row.id === item.id && row.name === item.name && row.station === item.station))) {
    console.warn(`${file}: excluded missing or ambiguous label`);
    return null;
  }
  if (capture.availability === null) {
    console.warn(`${file}: no successful signed-in lookup`);
    if (!DIAGNOSTIC) return null;
  }
  if (!existsSync(path.join(DATA, "photos", file))) fail(`${file}: not in ${DATA}/photos`);
  const dishes = unambiguousDishes(capture.dishes, capture.ambiguousFoodIds);
  const eligible = new Set(dishCandidates(dishes, null).flatMap(({ ids }) => ids));
  const ids = [...new Set(label.items.map((item) => item.id))];
  return {
    file, hall: capture.hall, meal: null, capture, dishes, stationOnly: false, decision: ids.some((id) => eligible.has(id)),
    units: ids.map((id) => ({ key: `dish:${id}`, kind: "dish", id })),
  };
}

function captureVectors(capture: ScanCapture, dishes: CaptureDish[], vectors: Record<string, { embedding: string; scale: number }>) {
  const available = new Map(capture.availability ?? []);
  const expected = new Set(dishCandidates(dishes, null).flatMap(({ ids }) => ids));
  const result = new Map<number, Float32Array>();
  for (const { id, name } of dishes) {
    if (!expected.has(id) || (!DIAGNOSTIC && available.get(id) !== name) || result.has(id)) continue;
    const vector = vectors[dishVectorKey(name)];
    if (!vector) fail(`Missing captured text vector for ${capture.id}. Rerun the embedding export.`);
    result.set(id, decodeEmbedding(vector.embedding, vector.scale));
  }
  return result;
}

function captureBaseline(dishes: CaptureDish[]): Chip[] {
  const candidates = dishCandidates(dishes, null);
  return [...candidates.filter((item) => item.isMain), ...candidates.filter((item) => !item.isMain)]
    .slice(0, 8).map(({ ids, label }) => ({ kind: "dish", ids: ids.slice(0, 1), label, alternates: [] }));
}

function printCaptured(rows: Row[]) {
  const byTab = new Map<string, Row[]>();
  for (const row of rows) {
    const scope = `${row.photo.hall}/${row.photo.capture!.menuTypeSlug}`;
    const group = byTab.get(scope);
    if (group) group.push(row);
    else byTab.set(scope, [row]);
  }
  for (const [scope, group] of byTab) {
    const decision = stats(group.filter(({ photo }) => photo.decision));
    const all = stats(group);
    const captures = group.map(({ photo }) => photo);
    const available = captures.reduce((total, photo) => total + (photo.capture!.availability?.length ?? 0), 0);
    const expected = captures.reduce((total, photo) => total + new Set(dishCandidates(photo.dishes, null).flatMap(({ ids }) => ids)).size, 0);
    const passes = decision.n >= 20 && decision.scanner >= PASS.recall && decision.gain >= PASS.gain;
    const rollout = DIAGNOSTIC || !USE_GRID || !USE_SLIC ? "diagnostic only" : passes ? "PASS" : "HOLD";
    console.log(`${scope} ${rollout}: ${decision.n} decision photos, recall ${pct(decision.scanner)}, baseline ${pct(decision.base)}, gain ${pct(decision.gain)}; all ${all.n} photos recall ${pct(all.scanner)}, signed-in vectors ${available}/${expected}`);
  }
}

function recall(units: Unit[], chips: Chip[]) {
  const found = units.filter((u) =>
    u.kind === "station"
      ? chips.some((c) => c.kind === "station" && c.station === u.station)
      : chips.some((c) => c.kind === "dish" && c.ids.includes(u.id!)),
  );
  return found.length / units.length;
}

// ---------- baseline ----------

// What the menu page shows without a photo (and without community scores, as
// before launch): station chips, then dish groups with a main, each shown as
// its first member in menu order, in menu order.
function baseline(groups: Group[], dishes: CaptureDish[]): Chip[] {
  const order = new Map<string, number>();
  dishes.forEach((d, i) => {
    const key = normalizeName(d.name);
    if (!order.has(key)) order.set(key, i);
  });
  const position = (m: Group[number]) => order.get(m.key) ?? 0;
  const stationChips = groups.filter((g) => g[0].kind === "station").map((g) => toChip(g[0], []));
  const dishChips = groups
    .filter((g) => g[0].kind === "dish" && g.some((m) => m.isMain))
    .map((g) => [...g].sort((a, b) => position(a) - position(b)))
    .sort((a, b) => position(a[0]) - position(b[0]))
    .map(([first, ...rest]) => toChip(first, rest));
  return [...stationChips, ...dishChips].slice(0, 8);
}

// ---------- photos ----------

// Crop embeddings per photo, cached on disk per model file.
async function photoVectors(photos: Photo[], dtype: VisionDtype) {
  const cacheFile = path.join(DATA, `.vectors-${dtype}-${LAYOUT}.json`);
  const cache: Record<string, { mtime: number; crops: number[][] }> = !MEASURE_TIME && existsSync(cacheFile)
    ? JSON.parse(await readFile(cacheFile, "utf8"))
    : {};
  let encode: Awaited<ReturnType<typeof imageEncoder>> | undefined;
  const out = new Map<string, Float32Array[]>();
  let changed = false;
  let elapsed = 0;
  let imageCount = 0;
  for (const photo of photos) {
    const file = path.join(DATA, "photos", photo.file);
    const mtime = (await stat(file)).mtimeMs;
    if (cache[photo.file]?.mtime !== mtime) {
      encode ??= await imageEncoder(dtype);
      const start = performance.now();
      const images = await cropImages(file);
      const vectors: Float32Array[] = [];
      for (let offset = 0; offset < images.length; offset += OVERVIEW_CROPS) {
        vectors.push(...await encode(images.slice(offset, offset + OVERVIEW_CROPS)));
      }
      elapsed += performance.now() - start;
      imageCount += images.length;
      cache[photo.file] = { mtime, crops: vectors.map((v) => Array.from(v)) };
      changed = true;
    }
    out.set(photo.file, cache[photo.file].crops.map((c) => Float32Array.from(c)));
  }
  if (MEASURE_TIME && photos.length) {
    console.log(`${dtype} ${LAYOUT}: ${(elapsed / photos.length).toFixed(0)} ms/photo for crops and encoding, ${(imageCount / photos.length).toFixed(1)} images/photo (model load excluded)`);
  } else if (changed) {
    await writeFile(cacheFile, JSON.stringify(cache));
  }
  return out;
}

// Same geometry as the phone (crops.ts): EXIF-rotated, long side 768, then
// each crop padded to a gray square. Resizing differs slightly from a canvas.
async function cropImages(file: string) {
  const { data, info } = await sharp(file)
    .rotate()
    .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [r, g, b] = PAD_RGB;
  const regions = USE_GRID ? gridCrops(info.width, info.height) : overviewCrops(info.width, info.height);
  if (USE_SLIC) {
    const { width, height } = slicSampleSize(info.width, info.height);
    const thumbnail = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
      .resize(width, height, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    regions.push(...slicCrops(thumbnail, width, height, info.width, info.height));
  }
  return Promise.all(
    regions.map(async (c) => {
      const square = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
        .extract({ left: c.sx, top: c.sy, width: c.sw, height: c.sh })
        .extend({ top: c.dy, bottom: c.size - c.sh - c.dy, left: c.dx, right: c.size - c.sw - c.dx, background: { r, g, b } })
        .raw()
        .toBuffer();
      return { data: new Uint8Array(square), width: c.size, height: c.size };
    }),
  );
}

// ---------- reporting ----------

type Row = { photo: Photo; scanner: number; base: number };

function stats(rows: Row[]) {
  const n = rows.length;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  const gains = rows.map((r) => r.scanner - r.base);
  const gain = mean(gains);
  const sd = Math.sqrt(gains.reduce((a, g) => a + (g - gain) ** 2, 0) / Math.max(1, n - 1));
  return { n, scanner: mean(rows.map((r) => r.scanner)), base: mean(rows.map((r) => r.base)), gain, se: sd / Math.sqrt(n || 1) };
}

const pct = (x: number) => x.toFixed(2);

function printPrimary(rows: Row[]) {
  const decision = rows.filter((r) => r.photo.decision);
  const s = stats(decision);
  console.log(`\nPrimary: ${PRIMARY.dtype}, ${LAYOUT}, PRIOR_MAIN log 1.5, GROUP_COS ${PRIMARY.groupCos}`);
  console.log(`Decision photos (${s.n}): scanner recall@8 ${pct(s.scanner)}, baseline ${pct(s.base)}, paired gain ${pct(s.gain)} ± ${pct(s.se)}`);
  for (const hall of new Set(decision.map((r) => r.photo.hall))) {
    const h = stats(decision.filter((r) => r.photo.hall === hall));
    console.log(`  ${hall} (${h.n}): scanner ${pct(h.scanner)}, baseline ${pct(h.base)}, gain ${pct(h.gain)}`);
  }
  const all = stats(rows);
  console.log(`All counted photos (${all.n}, context only): scanner ${pct(all.scanner)}, baseline ${pct(all.base)}, gain ${pct(all.gain)}`);

  const verdict =
    s.n < PASS.minPhotos
      ? `NO-GO: only ${s.n} decision photos (need ${PASS.minPhotos})`
      : s.scanner >= PASS.recall && s.gain >= PASS.gain
        ? "GO"
        : `NO-GO: needs recall ≥ ${PASS.recall} and gain ≥ ${PASS.gain}`;
  console.log(`\nDecision: ${verdict}`);
  console.log("\nPer photo (scanner / baseline):");
  for (const r of rows) console.log(`  ${r.photo.file}${r.photo.decision ? "" : " (not decision)"}: ${pct(r.scanner)} / ${pct(r.base)}`);
}

function summaryLine(config: Config, rows: Row[]) {
  const s = stats(rows.filter((r) => r.photo.decision));
  const prior = config.priorMain === 0 ? "0" : `log ${Math.exp(config.priorMain).toFixed(1)}`;
  return `${config.dtype.padEnd(5)}  ${prior.padEnd(7)}  ${String(config.groupCos).padEnd(5)}  ${String(s.n).padEnd(6)}  ${pct(s.scanner).padEnd(7)}  ${pct(s.base).padEnd(8)}  ${pct(s.gain)}`;
}

// ---------- helpers ----------

async function readJson<T>(file: string, what: string): Promise<T> {
  if (!existsSync(file)) fail(`missing ${what}`);
  return JSON.parse(await readFile(file, "utf8")) as T;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
