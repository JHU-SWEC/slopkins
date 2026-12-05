import { rectCrop, type Crop } from "./crops";

const SAMPLE_SIDE = 112;
const SEED_SPACING = 10;
const COMPACTNESS = 10;
const ITERATIONS = 5;
const MERGE_DISTANCE_SQUARED = 12 ** 2;
// Cap the CLIP work on busy plates. Simpler photos use fewer crops.
const MAX_CROPS = 8;
export const SLIC_LAYOUT = `slic-lab-112-top${MAX_CROPS}-v2`;

type Lab = [number, number, number];
type Center = { x: number; y: number; color: Lab };

export function slicSampleSize(width: number, height: number) {
  const scale = Math.min(1, SAMPLE_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const LINEAR_RGB = Array.from({ length: 256 }, (_, byte) => {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
const labCurve = (value: number) => value > 216 / 24389 ? Math.cbrt(value) : (24389 / 27 * value + 16) / 116;

function rgbToLab(r: number, g: number, b: number): Lab {
  const red = LINEAR_RGB[r], green = LINEAR_RGB[g], blue = LINEAR_RGB[b];
  const x = labCurve((0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047);
  const y = labCurve(0.2126729 * red + 0.7151522 * green + 0.0721750 * blue);
  const z = labCurve((0.0193339 * red + 0.1191920 * green + 0.9503041 * blue) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function colorDistance(a: Lab, b: Lab) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

/** Cluster nearby pixels using Lab color and image position, using a regular seed grid. */
function superpixels(pixels: Lab[], width: number, height: number) {
  const columns = Math.max(1, Math.round(width / SEED_SPACING));
  const rows = Math.max(1, Math.round(height / SEED_SPACING));
  const centers: Center[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = Math.floor((column + 0.5) * width / columns);
      const y = Math.floor((row + 0.5) * height / rows);
      centers.push({ x, y, color: pixels[y * width + x] });
    }
  }
  const spacing = Math.sqrt(pixels.length / centers.length);
  const radius = Math.ceil(2 * spacing);
  const positionWeight = (COMPACTNESS / spacing) ** 2;
  const labels = new Int16Array(pixels.length);
  const distances = new Float32Array(pixels.length);

  for (let iteration = 0; iteration < ITERATIONS; iteration++) {
    distances.fill(Infinity);
    centers.forEach((center, label) => {
      const right = Math.min(width - 1, Math.ceil(center.x) + radius);
      const bottom = Math.min(height - 1, Math.ceil(center.y) + radius);
      for (let y = Math.max(0, Math.floor(center.y) - radius); y <= bottom; y++) {
        for (let x = Math.max(0, Math.floor(center.x) - radius); x <= right; x++) {
          const i = y * width + x;
          const spatial = (x - center.x) ** 2 + (y - center.y) ** 2;
          const distance = colorDistance(pixels[i], center.color) + spatial * positionWeight;
          if (distance < distances[i]) {
            distances[i] = distance;
            labels[i] = label;
          }
        }
      }
    });

    const totals = centers.map(() => ({ x: 0, y: 0, l: 0, a: 0, b: 0, count: 0 }));
    pixels.forEach(([l, a, b], i) => {
      const total = totals[labels[i]];
      total.x += i % width;
      total.y += Math.floor(i / width);
      total.l += l;
      total.a += a;
      total.b += b;
      total.count++;
    });
    totals.forEach(({ x, y, l, a, b, count }, i) => {
      if (count) centers[i] = { x: x / count, y: y / count, color: [l / count, a / count, b / count] };
    });
  }
  return { labels, centers };
}

type Region = { left: number; top: number; right: number; bottom: number; score: number };

/** Merge adjacent superpixels of similar color and keep coherent regions away from the frame. */
function localRegions(labels: Int16Array, centers: Center[], width: number, height: number) {
  const candidates: Region[] = [];
  const visited = new Uint8Array(labels.length);
  const queue = new Int32Array(labels.length);
  for (let start = 0; start < labels.length; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    queue[0] = start;
    let count = 1;
    let left = width, top = height, right = 0, bottom = 0;
    const enqueue = (neighbor: number, color: Lab) => {
      if (visited[neighbor] || colorDistance(centers[labels[neighbor]].color, color) > MERGE_DISTANCE_SQUARED) return;
      visited[neighbor] = 1;
      queue[count++] = neighbor;
    };
    for (let read = 0; read < count; read++) {
      const i = queue[read];
      const x = i % width;
      const y = Math.floor(i / width);
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
      const { color } = centers[labels[i]];
      if (x > 0) enqueue(i - 1, color);
      if (x + 1 < width) enqueue(i + 1, color);
      if (y > 0) enqueue(i - width, color);
      if (y + 1 < height) enqueue(i + width, color);
    }
    if (left === 0 || top === 0 || right === width || bottom === height) continue;
    const w = right - left, h = bottom - top;
    const area = w * h;
    const fill = count / area;
    const shortSide = Math.min(w, h);
    // Small sides can occupy a single superpixel. Require a tighter shape
    // for these regions so stray flecks do not add extra CLIP work.
    const minFill = count < labels.length * 0.02 ? 0.68 : 0.55;
    if (count < labels.length * 0.009 || shortSide < 7 ||
        area > labels.length * 0.35 || fill < minFill ||
        Math.max(w, h) > 3 * shortSide) continue;
    candidates.push({ left, top, right, bottom, score: count * fill });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

/** Propose padded crops from an RGBA thumbnail of the scaled photo. */
export function slicCrops(rgba: ArrayLike<number>, width: number, height: number, photoWidth: number, photoHeight: number): Crop[] {
  if (Math.min(width, height) < 2 * SEED_SPACING || Math.max(width, height) > SAMPLE_SIDE ||
      rgba.length !== 4 * width * height) return [];
  const pixels = Array.from({ length: width * height }, (_, i) => rgbToLab(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]));
  const { labels, centers } = superpixels(pixels, width, height);
  const crops: Crop[] = [];
  for (const { left, top, right, bottom } of localRegions(labels, centers, width, height)) {
    const pad = Math.max(2, Math.round(0.12 * Math.max(right - left, bottom - top)));
    const x = Math.max(0, left - pad);
    const y = Math.max(0, top - pad);
    const w = Math.min(width, right + pad) - x;
    const h = Math.min(height, bottom + pad) - y;
    const crop = rectCrop(x * photoWidth / width, y * photoHeight / height, w * photoWidth / width, h * photoHeight / height);
    // Filter duplicate views by geometry. Separate regions can still produce
    // the same dish prediction; the scorer takes the strongest crop per dish.
    if (crops.some((other) => largelyOverlaps(crop, other))) continue;
    crops.push(crop);
    if (crops.length === MAX_CROPS) break;
  }
  return crops;
}

function largelyOverlaps(a: Crop, b: Crop) {
  const width = Math.min(a.sx + a.sw, b.sx + b.sw) - Math.max(a.sx, b.sx);
  const height = Math.min(a.sy + a.sh, b.sy + b.sh) - Math.max(a.sy, b.sy);
  return width > 0 && height > 0 && width * height > 0.5 * Math.min(a.sw * a.sh, b.sw * b.sh);
}
