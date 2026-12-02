// CLIP text embeddings of every FFC and Nolan's dish (this week and next),
// for the plate scanner.
//
//   npx tsx scripts/embed-dishes.ts
//     Upserts them into dish_embeddings. Needs NEXT_PUBLIC_SUPABASE_URL and
//     SUPABASE_SECRET_KEY in the environment (the GitHub Actions job sets them).
//   npx tsx scripts/embed-dishes.ts --out scripts/plate-scan-data/embed
//     Writes embeddings.json, menus/<hall>/<menuTypeSlug>/<date>.json and
//     report.txt there, for the offline test (scripts/eval-plate-scan.ts).
//   npx tsx scripts/embed-dishes.ts --stations
//     Rewrites features/plate-scan/stations.json (build-your-own station prompts).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { encodeEmbedding } from "@/features/plate-scan/codec";
import { MODEL } from "@/features/plate-scan/model";
import { isComposite, isCondiment, SKIP_STATIONS } from "@/features/plate-scan/names";
import { dishPrompts, PROMPT_VERSION, STATION_PROMPTS } from "@/features/plate-scan/prompts";
import { average, textEncoder } from "./plate-scan/clip";
import { fetchAllMenus } from "./plate-scan/menus";

async function main() {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf("--out");
  const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined;
  if (args.includes("--stations")) return writeStations();
  if (!outDir) supabaseEnv(); // fail fast, before the slow part
  const days = await fetchAllMenus();
  const names = new Map<number, string>();
  for (const day of days) for (const dish of day.dishes) names.set(dish.id, dish.name);
  console.log(`${days.length} menu-days, ${names.size} dishes`);

  const encode = await textEncoder();
  const ids = [...names.keys()];
  const prompts = ids.flatMap((id) => dishPrompts(names.get(id)!));
  const perDish = prompts.length / ids.length;
  const vectors = await encode(prompts);

  const items: Record<number, Item> = {};
  ids.forEach((id, i) => {
    const vector = average(vectors.slice(i * perDish, (i + 1) * perDish));
    items[id] = { name: names.get(id)!, ...encodeEmbedding(vector) };
  });
  const report = buildReport(days);
  if (!outDir) return upload(items, report);

  await mkdir(outDir, { recursive: true });
  await writeFile(
    path.join(outDir, "embeddings.json"),
    JSON.stringify({ model: MODEL, promptVersion: PROMPT_VERSION, items }),
  );

  for (const day of days) {
    if (day.dishes.length === 0) continue;
    const dir = path.join(outDir, "menus", day.hall, day.menuTypeSlug);
    await mkdir(dir, { recursive: true });
    const dishes = day.dishes.map(({ id, name, station, isMain }) => ({ id, name, station, isMain }));
    await writeFile(path.join(dir, `${day.date}.json`), JSON.stringify({ meal: day.meal, dishes }));
  }

  await writeFile(path.join(outDir, "report.txt"), report);
  console.log(`Wrote ${outDir} (see report.txt for stations and dropped names)`);
}

function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, or use --out <dir>.");
    process.exit(1);
  }
  return { url, key };
}

type Item = { name: string; embedding: string; scale: number };

// Upserts every dish's embedding. Rewriting all of them each run means renames
// and prompt changes need no bookkeeping.
async function upload(items: Record<number, Item>, report: string) {
  const { url, key } = supabaseEnv();
  const supabase = createClient<Database>(url, key, { auth: { persistSession: false } });
  const updatedAt = new Date().toISOString();
  const rows = Object.entries(items).map(([id, item]) => ({
    nutrislice_food_id: Number(id),
    model: MODEL,
    prompt_version: PROMPT_VERSION,
    name: item.name,
    embedding: item.embedding,
    scale: item.scale,
    updated_at: updatedAt,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase
      .from("dish_embeddings")
      .upsert(rows.slice(i, i + 200), { onConflict: "nutrislice_food_id,model,prompt_version" });
    if (error?.code === "PGRST205") {
      console.warn("dish_embeddings doesn't exist yet; push the migration first. Nothing uploaded.");
      return;
    }
    if (error) throw new Error(`Upload failed: ${error.message}`);
  }
  console.log(`Upserted ${rows.length} embeddings (${MODEL}, prompts v${PROMPT_VERSION}).\n`);
  console.log(report);
}

function buildReport(days: Awaited<ReturnType<typeof fetchAllMenus>>) {
  const hotLine = new Set<string>();
  const composite = new Map<string, Set<string>>();
  const dropped = new Set<string>();
  for (const day of days) {
    for (const dish of day.dishes) {
      if (SKIP_STATIONS.has(dish.station)) continue;
      if (isComposite(dish.station, day.meal)) {
        const key = `${dish.station} (${day.meal})`;
        composite.set(key, (composite.get(key) ?? new Set()).add(dish.name));
        continue;
      }
      hotLine.add(`${dish.station} (${day.meal})`);
      if (isCondiment(dish.name)) dropped.add(dish.name);
    }
  }
  // A new station shows up here first: add it to names.ts if it's build-your-own or not food.
  const lines = ["# Stations suggested dish by dish", ...[...hotLine].sort(), ""];
  lines.push(`# Dropped as condiments or toppings (${dropped.size})`, ...[...dropped].sort(), "");
  for (const [station, items] of [...composite].sort()) {
    lines.push(`# ${station}: ${items.size} items`, [...items].sort().join(", "), "");
  }
  return lines.join("\n");
}

async function writeStations() {
  const encode = await textEncoder();
  const stations: Record<string, number[]> = {};
  for (const [station, prompts] of Object.entries(STATION_PROMPTS)) {
    const vector = average(await encode(prompts));
    stations[station] = Array.from(vector, (v) => Math.round(v * 1e5) / 1e5);
  }
  const file = path.join("features", "plate-scan", "stations.json");
  await writeFile(file, JSON.stringify({ model: MODEL, promptVersion: PROMPT_VERSION, stations }) + "\n");
  console.log(`Wrote ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
