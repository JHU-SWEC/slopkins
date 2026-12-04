// Page side of the plate scanner: starts the worker, reads dish embeddings
// from Supabase, checks the model cache, and logs which chips a scan showed.
import "client-only";
import { createClient } from "@/lib/supabase/client";
import type { Group } from "./candidates";
import { decodeEmbedding } from "./codec";
import { CLIP_MODEL, CLIP_REVISION, MODEL, TUNED_MODEL, VISION_DTYPE } from "./model";
import type { Meal } from "./names";
import { PROMPT_VERSION } from "./prompts";
import type { ScanRequest, ScanResponse, Timings } from "./protocol";
import type { Chip } from "./score";

export type Scanner = {
  load(): Promise<void>;
  suggest(bitmap: ImageBitmap, groups: Group[], priorMain: number): Promise<{ chips: Chip[]; timings: Timings }>;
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
      return { chips: response.chips, timings: response.timings };
    },
    dispose() {
      worker.terminate();
      for (const { reject } of pending.values()) reject(new Error("Scan cancelled"));
      pending.clear();
    },
  };
}

/**
 * Stored embeddings for these food ids, as unit vectors (missing ids are left
 * out), and which model made them. Uses the JHU fine-tuned ones when they
 * cover every dish the original model does, else the original ones: the two
 * never mix in one scan, since their scores aren't comparable.
 */
export async function fetchEmbeddings(ids: number[]) {
  const { data, error } = await createClient()
    .from("dish_embeddings")
    .select("nutrislice_food_id, model, embedding, scale")
    .in("nutrislice_food_id", ids)
    .in("model", [MODEL, TUNED_MODEL])
    .eq("prompt_version", PROMPT_VERSION);
  if (error) throw new Error(error.message);
  const tunedIds = new Set(data.filter((row) => row.model === TUNED_MODEL).map((row) => row.nutrislice_food_id));
  const model =
    tunedIds.size > 0 && data.every((row) => tunedIds.has(row.nutrislice_food_id)) ? TUNED_MODEL : MODEL;
  const vectors = new Map(
    data
      .filter((row) => row.model === model)
      .map((row) => [row.nutrislice_food_id, decodeEmbedding(row.embedding, row.scale)]),
  );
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

/** Records which chips a scan showed, to compare with the meal logged later. Best effort. */
export function logScan(hallSlug: string, meal: Meal, chips: Chip[], model: string) {
  void createClient()
    .from("plate_scans")
    .insert({
      dining_hall_slug: hallSlug,
      meal,
      model,
      prompt_version: PROMPT_VERSION,
      chips: chips.map(({ kind, ids }) => ({ kind, ids })),
    })
    .then(({ error }) => {
      if (error) console.warn("[plate-scan] couldn't log scan:", error.message);
    });
}
