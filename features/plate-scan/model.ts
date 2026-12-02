// Which CLIP model the plate scanner uses. Everything that loads it or tags
// stored embeddings reads these, so changing one re-keys the embeddings.

/** OpenAI CLIP ViT-B/32 as ONNX (MIT). */
export const CLIP_MODEL = "Xenova/clip-vit-base-patch32";
/** Pinned by full sha so the weights can never change under us. */
export const CLIP_REVISION = "6b7c523703ae26e39be4b03774966f8571c7f523";
/** Stored with each embedding (dish_embeddings.model). */
export const MODEL = `clip-vit-b32@${CLIP_REVISION.slice(0, 8)}`;

/** Image encoder weights on the phone: "q4" (63.6 MB) or "q8" (89.1 MB). */
export type VisionDtype = "q4" | "q8";
export const VISION_DTYPE: VisionDtype = "q4";
