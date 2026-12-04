// CLIP in Node for the plate-scan scripts: the text encoder (fp32) for dish
// names and the image encoder (same weights as phones) for test photos.
import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
  type Tensor,
} from "@huggingface/transformers";
import { CLIP_MODEL, CLIP_REVISION, TEXT_DTYPE, type VisionDtype } from "@/features/plate-scan/model";
import { normalize } from "@/features/plate-scan/codec";

env.cacheDir = ".cache/transformers";

const load = { revision: CLIP_REVISION };

function rows(tensor: Tensor) {
  const [n, dim] = tensor.dims;
  const data = tensor.data as Float32Array;
  return Array.from({ length: n }, (_, i) => normalize(data.slice(i * dim, (i + 1) * dim)));
}

export async function textEncoder() {
  const tokenizer = await AutoTokenizer.from_pretrained(CLIP_MODEL, load);
  const model = await CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL, { ...load, dtype: TEXT_DTYPE });
  /** Unit vectors, one per text. */
  return async (texts: string[]) => {
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const inputs = tokenizer(texts.slice(i, i + 64), { padding: true, truncation: true });
      const { text_embeds } = await model(inputs);
      out.push(...rows(text_embeds));
    }
    return out;
  };
}

/** Average of several prompts' unit vectors, re-normalized. */
export function average(vectors: Float32Array[]) {
  const sum = new Float32Array(vectors[0].length);
  for (const v of vectors) v.forEach((x, i) => (sum[i] += x));
  return normalize(sum);
}

export async function imageEncoder(dtype: VisionDtype) {
  const processor = await AutoProcessor.from_pretrained(CLIP_MODEL, load);
  const model = await CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { ...load, dtype });
  /** Unit vectors, one per RGB image. */
  return async (images: { data: Uint8Array; width: number; height: number }[]) => {
    const raw = images.map((img) => new RawImage(new Uint8ClampedArray(img.data), img.width, img.height, 3));
    const inputs = await processor(raw);
    const { image_embeds } = await model(inputs);
    return rows(image_embeds);
  };
}
