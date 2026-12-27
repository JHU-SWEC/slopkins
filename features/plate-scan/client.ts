import { OVERVIEW_CROPS } from "./crops";
// Page side of the plate scanner: starts the worker, reads dish embeddings
// from Supabase, checks the model cache, and logs which chips a scan showed.
import "client-only";
import { createClient } from "@/lib/supabase/client";
import { isStationItem, stationItems, type Group } from "./candidates";
import type { MenuDish } from "@slopkins/core/menu-types";
import { decodeEmbedding, encodeEmbedding } from "./codec";
import { CLIP_MODEL, CLIP_REVISION, MODEL, TUNED_MODEL, tunedEmbeddingsEnabled, VISION_DTYPE } from "./model";
import { normalizeName, type Meal } from "./names";
import { PROMPT_VERSION } from "./prompts";
import type { ScanRequest, ScanResponse, Timings } from "./protocol";
import { suggest, type Chip } from "./score";

export type Scanner = {
  load(): Promise<void>;
  suggest(bitmap: ImageBitmap, groups: Group[], priorMain: number): Promise<{ chips: Chip[]; crops: Float32Array[]; timings: Timings }>;
  /** Stops the worker (freeing the model's memory) and rejects anything pending. */
  dispose(): void;
};

declare global {
  interface Window {
    /** Manual testing only: a fake scanner used instead of the worker. */
    __plateScanMock?: Scanner;
  }
}

export function createScanner(onProgress: (loaded: number, total: number) => void): Scanner {
  if (window.__plateScanMock) return window.__plateScanMock;

  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const pending = new Map<number, { resolve: (value: ScanResponse) => void; reject: (error: Error) => void }>();
  let nextId = 0;

  worker.onmessage = (event: MessageEvent<ScanResponse>) => {
    const message = event.data;
    if (message.type === "progress") return onProgress(message.loaded, message.total);
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.type === "error") waiter.reject(new Error(message.message));
    else waiter.resolve(message);
  };
  worker.onerror = (event) => {
    for (const { reject } of pending.values()) reject(new Error(event.message || "Scanner crashed"));
    pending.clear();
  };

  function send(request: ScanRequest, transfer: Transferable[] = []) {
    return new Promise<ScanResponse>((resolve, reject) => {
      pending.set(request.id, { resolve, reject });
      worker.postMessage(request, transfer);
    });
  }

  return {
    async load() {
      await send({ type: "load", id: nextId++ });
    },
    async suggest(bitmap, groups, priorMain) {
      const response = await send({ type: "suggest", id: nextId++, bitmap, groups, priorMain }, [bitmap]);
      if (response.type !== "suggestions") throw new Error("Unexpected scanner response");
      return { chips: response.chips, crops: response.crops, timings: response.timings };
    },
    dispose() {
      worker.terminate();
      for (const { reject } of pending.values()) reject(new Error("Scan cancelled"));
      pending.clear();
    },
  };
}

export type Embeddings = { vectors: Map<number, Float32Array>; model: string };

/**
 * Stored embeddings for these food ids, as unit vectors (missing ids are left
 * out), and which model made them. Without `model`, and only when
 * NEXT_PUBLIC_PLATE_SCAN_TUNED=1, uses the JHU fine-tuned ones when they cover
 * every dish the original model does, else the original ones: the two never
 * mix in one scan, since their scores aren't comparable. With the flag off the
 * query is the same as before tuning existed.
 */
export async function fetchEmbeddings(
  expected: ReadonlyMap<number, string>,
  { signal, batchSize = expected.size, model: only }: { signal?: AbortSignal; batchSize?: number; model?: string } = {},
): Promise<Embeddings> {
  if (!expected.size) return { vectors: new Map(), model: only ?? MODEL };
  const models = only ? [only] : tunedEmbeddingsEnabled ? [MODEL, TUNED_MODEL] : [MODEL];
  const client = createClient();
  const ids = [...expected.keys()];
  const rows: { id: number; model: string; embedding: string; scale: number }[] = [];
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const filter = client.from("dish_embeddings")
      .select("nutrislice_food_id, name, model, embedding, scale")
      .in("nutrislice_food_id", ids.slice(offset, offset + batchSize));
    const query = (models.length === 1 ? filter.eq("model", models[0]) : filter.in("model", models))
      .eq("prompt_version", PROMPT_VERSION);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw new Error(error.message);
    for (const row of data) {
      // A stale name means the dish was renamed since it was embedded.
      if (expected.get(row.nutrislice_food_id) === row.name) {
        rows.push({ id: row.nutrislice_food_id, model: row.model, embedding: row.embedding, scale: row.scale });
      }
    }
  }
  const tuned = new Set(rows.filter((row) => row.model === TUNED_MODEL).map((row) => row.id));
  const model = models.length === 1
    ? models[0]
    : tuned.size > 0 && rows.every((row) => tuned.has(row.id)) ? TUNED_MODEL : MODEL;
  // Decode only the set that's used.
  const vectors = new Map(rows.filter((row) => row.model === model)
    .map((row) => [row.id, decodeEmbedding(row.embedding, row.scale)]));
  return { vectors, model };
}

const MODEL_FILE = VISION_DTYPE === "q4" ? "vision_model_q4.onnx" : "vision_model_quantized.onnx";
const MODEL_URL = `https://huggingface.co/${CLIP_MODEL}/resolve/${CLIP_REVISION}/onnx/${MODEL_FILE}`;
/** About how much the first scan downloads (model file plus runtime), in MB. */
export const FIRST_DOWNLOAD_MB = VISION_DTYPE === "q4" ? 68 : 93;

/** Whether the model is already in the browser's cache (Transformers.js's Cache API store). */
export async function isModelCached() {
  try {
    if (!("caches" in window)) return false;
    const cache = await caches.open("transformers-cache");
    return Boolean(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

/** Asks the browser to keep the cached model (window-only API). Fine if refused. */
export function requestPersist() {
  navigator.storage?.persist?.().catch(() => {});
}


type StationStatus = "loading" | "none" | "ready" | "partial" | "empty" | "failed" | "timeout" | "cancelled";
export type StationResults = { status: StationStatus; items: Record<string, Chip[]> };

/** Exposed results get exactly one snapshot, even when station work is cancelled. */
export function recordScan(
  id: string,
  menu: { hallSlug: string; meal: Meal | null; date: string; menuTypeSlug: string; model: string },
  chips: Chip[],
  crops: Float32Array[],
  consent: Promise<string | null>,
) {
  const supabase = createClient();
  let saved: Promise<boolean> | undefined;
  let complete!: (ok: boolean) => void;
  const completion = new Promise<boolean>((resolve) => { complete = resolve; });
  let sequence = 0;
  const pending: (() => void)[] = [];
  function item(chip: Chip, station = chip.station) {
    return { kind: chip.kind, ids: chip.ids, name: normalizeName(chip.label), station: station ?? null };
  }

  return {
    completion,
    event(action: "open" | "add" | "remove", chip: Chip, station?: string) {
      if (sequence >= 1000) return;
      const eventId = ++sequence;
      const send = () => {
        void saved?.then(async (ok) => {
          if (!ok) return;
          const { error } = await supabase.rpc("add_plate_scan_event", {
            p_scan: id, p_sequence: eventId, p_action: action,
            p_item: { ...item(chip, station), ids: chip.ids.slice(0, 1) },
          });
          if (error) console.warn("[plate-scan] couldn't record interaction", error.message);
        });
      };
      if (saved) send();
      else pending.push(send);
    },
    finalize(results: StationResults) {
      if (saved) return;
      saved = Promise.resolve(supabase.from("plate_scans").insert({
        scan_uuid: id,
        dining_hall_slug: menu.hallSlug,
        meal: menu.meal,
        menu_type_slug: menu.menuTypeSlug,
        served_on: menu.date,
        model: menu.model,
        prompt_version: PROMPT_VERSION,
        chips: chips.map((chip) => item(chip)),
        station_results: {
          status: results.status,
          items: Object.fromEntries(Object.entries(results.items).map(([station, items]) => [station, items.map((chip) => item(chip, station))])),
        },
      })).then(({ error }) => {
        if (!error || error.code === "23505") return true;
        console.warn("[plate-scan] couldn't log scan:", error.message);
        return false;
      }).catch(() => false);
      void saved.then(complete);
      pending.splice(0).forEach((send) => send());
      void Promise.all([saved, consent]).then(async ([ok, token]) => {
        if (!ok || !token || crops.length === 0) return;
        const { error } = await supabase.rpc("save_plate_scan_vector", {
          p_scan: id, p_token: token,
          p_vector: {
            model: CLIP_MODEL, revision: CLIP_REVISION, dtype: VISION_DTYPE,
            preprocessing: "oriented-long-side-768-gray-square-v1", layout: "full-center-60-v1",
            // Preserve the existing two-vector payload and its storage limit.
            codec: "int8-scale-base64-v1", crops: crops.slice(0, OVERVIEW_CROPS).map(encodeEmbedding),
          },
        });
        if (error) console.warn("[plate-scan] couldn't save optional vectors", error.message);
      }).catch(() => {});
    },
  };
}

/** Fetch only items at suggested stations, in small batches for the REST URL. */
export async function rankStations(
  dishes: MenuDish[], chips: Chip[], crops: Float32Array[],
  signal: AbortSignal, model: string,
): Promise<StationResults> {
  const stations = new Set(chips.flatMap((chip) => chip.station ? [chip.station] : []));
  if (!stations.size) return { status: "none", items: {} };
  const expected = new Map(dishes.filter((dish) => stations.has(dish.station) && isStationItem(dish.name))
    .map((dish) => [dish.id, dish.name]));
  const entries = [...expected];
  const batches: Map<number, string>[] = [];
  for (let offset = 0; offset < entries.length; offset += 80) batches.push(new Map(entries.slice(offset, offset + 80)));
  // Recheck the server read policy even for IDs that were visible in the first pass.
  const reads = await Promise.allSettled(batches.map((batch) => fetchEmbeddings(batch, { signal, model })));
  const vectors = new Map<number, Float32Array>();
  let failed = 0;
  for (const read of reads) {
    if (read.status === "rejected") failed++;
    else for (const [id, vector] of read.value.vectors) vectors.set(id, vector);
  }
  const items = Object.fromEntries([...stations].map((station) => [
    station, suggest(stationItems(dishes, station, vectors), crops, { priorMain: 0, top: 6 }),
  ]));
  const status = Object.values(items).some((list) => list.length > 0)
    ? failed || entries.some(([id]) => !vectors.has(id)) ? "partial" : "ready"
    : failed ? "failed" : "empty";
  return { status, items };
}
