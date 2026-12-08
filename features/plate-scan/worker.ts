// The plate scanner's Web Worker: runs CLIP's image encoder on overview, grid, and SLIC crops of
// the photo and ranks the tab's candidates (score.ts). The only file in the
// app that loads Transformers.js, so it stays out of every page bundle.
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from "@huggingface/transformers";
import { normalize } from "./codec";
import { OVERVIEW_CROPS, PAD_RGB, gridCrops, type Crop } from "./crops";
import { CLIP_MODEL, CLIP_REVISION, ORT_WASM_PATHS, VISION_DTYPE } from "./model";
import type { ScanRequest, ScanResponse, Timings } from "./protocol";
import { suggest } from "./score";
import { slicCrops, slicSampleSize } from "./slic";

env.allowLocalModels = false;
const wasm = env.backends.onnx.wasm!;
// A copy: Transformers.js replaces .mjs with a blob URL once it has cached it.
wasm.wasmPaths = { ...ORT_WASM_PATHS };
// Multithreading needs cross-origin isolation headers, which the site doesn't set.
wasm.numThreads = 1;

const post = (message: ScanResponse, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

type Loaded = {
  processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>;
  model: Awaited<ReturnType<typeof CLIPVisionModelWithProjection.from_pretrained>>;
  timings: Pick<Timings, "modelRead" | "setup">;
};
let loading: Promise<Loaded> | null = null;

function load() {
  loading ??= (async () => {
    const start = performance.now();
    let modelRead: number | undefined;
    const [processor, model] = await Promise.all([
      AutoProcessor.from_pretrained(CLIP_MODEL, { revision: CLIP_REVISION }),
      CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, {
        revision: CLIP_REVISION,
        device: "wasm",
        dtype: VISION_DTYPE,
        progress_callback: (info) => {
          if (info.status === "progress_total") post({ type: "progress", loaded: info.loaded, total: info.total });
          if (info.status === "done" && info.file.endsWith(".onnx")) modelRead = performance.now() - start;
        },
      }),
    ]);
    const setup = modelRead === undefined ? undefined : performance.now() - start - modelRead;
    return { processor, model, timings: { modelRead, setup } };
  })();
  // A failed load (e.g. offline) can be retried.
  loading.catch(() => (loading = null));
  return loading;
}

// Each crop padded to a gray square, so CLIP's center crop doesn't cut it.
function cropImages(bitmap: ImageBitmap, regions: Crop[]) {
  return regions.map((crop) => {
    const canvas = new OffscreenCanvas(crop.size, crop.size);
    const context = canvas.getContext("2d")!;
    context.fillStyle = `rgb(${PAD_RGB.join(",")})`;
    context.fillRect(0, 0, crop.size, crop.size);
    context.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, crop.dx, crop.dy, crop.sw, crop.sh);
    return RawImage.fromCanvas(canvas);
  });
}

function colorGuidedCrops(bitmap: ImageBitmap): Crop[] {
  try {
    const { width, height } = slicSampleSize(bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return [];
    context.fillStyle = `rgb(${PAD_RGB.join(",")})`;
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const thumbnail = context.getImageData(0, 0, width, height);
    return slicCrops(thumbnail.data, width, height, bitmap.width, bitmap.height);
  } catch {
    // A failed thumbnail read should still leave the overview and grid crops usable.
    return [];
  }
}

self.onmessage = async (event: MessageEvent<ScanRequest>) => {
  const request = event.data;
  try {
    const { processor, model, timings } = await load();
    if (request.type === "load") return post({ type: "loaded", id: request.id });

    const selectionStart = performance.now();
    const regions = [
      ...gridCrops(request.bitmap.width, request.bitmap.height),
      ...colorGuidedCrops(request.bitmap),
    ];
    const start = performance.now();
    const cropSelection = start - selectionStart;
    const crops: Float32Array[] = [];
    // Keep the original two-image inference batch size on phones.
    for (let offset = 0; offset < regions.length; offset += OVERVIEW_CROPS) {
      const inputs = await processor(cropImages(request.bitmap, regions.slice(offset, offset + OVERVIEW_CROPS)));
      const { image_embeds } = await model(inputs);
      const [count, dim] = image_embeds.dims as number[];
      const data = image_embeds.data as Float32Array;
      for (let i = 0; i < count; i++) crops.push(normalize(data.slice(i * dim, (i + 1) * dim)));
    }
    const chips = suggest(request.groups, crops, { priorMain: request.priorMain, mergeFamilies: true });
    post({ type: "suggestions", id: request.id, chips, crops, timings: { ...timings, cropSelection, inference: performance.now() - start } });
  } catch (error) {
    post({ type: "error", id: request.id, message: error instanceof Error ? error.message : String(error) });
  } finally {
    if (request.type === "suggest") request.bitmap.close();
  }
};
