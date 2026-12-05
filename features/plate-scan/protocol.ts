// Messages between the page (client.ts) and the scanner's worker (worker.ts).
import type { Group } from "./candidates";
import type { Chip } from "./score";

/** Time spent in each stage, in ms, for tuning on phones. */
export type Timings = {
  /** Reading the model file (download, or the browser cache after the first time). */
  modelRead?: number;
  /** WASM fetch and compile plus session creation, which happen together. */
  setup?: number;
  /** Finding local crops from the scaled photo. */
  cropSelection: number;
  inference: number;
};

export type ScanRequest =
  | { type: "load"; id: number }
  | { type: "suggest"; id: number; bitmap: ImageBitmap; groups: Group[]; priorMain: number };

export type ScanResponse =
  | { type: "progress"; loaded: number; total: number }
  | { type: "loaded"; id: number }
  | { type: "suggestions"; id: number; chips: Chip[]; crops: Float32Array[]; timings: Timings }
  | { type: "error"; id: number; message: string };
