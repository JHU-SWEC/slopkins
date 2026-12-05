// Where the scanner crops a photo. CLIP's processor resizes the short side to
// 224 and center-crops, which would cut off the sides of a non-square crop, so
// every crop is padded to a square with gray first. Pure geometry: the worker
// draws it on OffscreenCanvas, the eval script with sharp.

export const PAD_RGB = [128, 128, 128] as const;
/** Photos are scaled so their long side is this many pixels before cropping. */
export const LONG_SIDE = 768;

export type Crop = {
  /** Source rectangle, in pixels of the scaled photo. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Side of the square it's padded into; the crop sits centered at (dx, dy). */
  size: number;
  dx: number;
  dy: number;
};

export const GRID_LAYOUT = "full-center-60-grid-56-v2";
export const OVERVIEW_CROPS = 2;

/** Whole photo and center, in the order expected by scoring and saved vectors. */
export function overviewCrops(width: number, height: number): Crop[] {
  return [
    rectCrop(0, 0, width, height),
    rectCrop(width * 0.2, height * 0.2, width * 0.6, height * 0.6),
  ];
}

/** Overview crops followed by four overlapping close-ups. */
export function gridCrops(width: number, height: number): Crop[] {
  const tile = 0.56;
  const offset = 1 - tile;
  return [
    ...overviewCrops(width, height),
    ...[0, offset].flatMap((y) => [0, offset].map((x) =>
      rectCrop(width * x, height * y, width * tile, height * tile),
    )),
  ];
}

export function rectCrop(x: number, y: number, w: number, h: number): Crop {
  const sx = Math.round(x);
  const sy = Math.round(y);
  const sw = Math.max(1, Math.round(x + w) - sx);
  const sh = Math.max(1, Math.round(y + h) - sy);
  const size = Math.max(sw, sh);
  return { sx, sy, sw, sh, size, dx: Math.floor((size - sw) / 2), dy: Math.floor((size - sh) / 2) };
}

/** Scale so the long side is LONG_SIDE (never upscales). */
export function scaledSize(width: number, height: number) {
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
