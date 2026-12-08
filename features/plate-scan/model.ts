// Which CLIP model the plate scanner uses. Everything that loads it or tags
// stored embeddings reads these, so changing one re-keys the embeddings.
import ort from "./ort.json";

/** OpenAI CLIP ViT-B/32 as ONNX (MIT). */
export const CLIP_MODEL = "Xenova/clip-vit-base-patch32";
/** Pinned by full sha so the weights can never change under us. */
export const CLIP_REVISION = "6b7c523703ae26e39be4b03774966f8571c7f523";
/** Stored with each embedding (dish_embeddings.model). */
export const MODEL = `clip-vit-b32@${CLIP_REVISION.slice(0, 8)}`;
/**
 * Embeddings from the text encoder fine-tuned on JHU meals
 * (scripts/plate-scan/train/). Same image encoder, so phones download
 * nothing new. Each promotion overwrites these rows; plate_scan_models
 * records which training run was live when.
 */
export const TUNED_MODEL = `${MODEL}+jhu`;

/**
 * Use dish vectors from the fine-tuned text encoder (scripts/plate-scan/train/)
 * when they cover a tab. Off by default: the pipeline can train and promote
 * models without changing what phones see. Read at build time, so turning it
 * off again is a redeploy.
 */
export const tunedEmbeddingsEnabled = process.env.NEXT_PUBLIC_PLATE_SCAN_TUNED === "1";

/** Changing these incompatibly also requires a new prompt lookup version. */
export const TEXT_DTYPE = "fp32";
export const TEXT_VECTOR_CODEC = "int8-scale-base64-v1";

/** Image encoder weights on the phone: "q4" (63.6 MB) or "q8" (89.1 MB). */
export type VisionDtype = "q4" | "q8";
export const VISION_DTYPE: VisionDtype = "q4";

/** ONNX Runtime's plain WASM build, copied into public/ by scripts/copy-ort.mjs. */
export const ORT_VERSION: string = ort.version;
export const ORT_WASM_PATHS = {
  mjs: `/ort/${ORT_VERSION}/ort-wasm-simd-threaded.mjs`,
  wasm: `/ort/${ORT_VERSION}/ort-wasm-simd-threaded.wasm`,
} as const;
