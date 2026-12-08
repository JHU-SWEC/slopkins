// A plate photo cut into the scanner's crops, for the Node scripts (the eval
// and the training export). Same geometry as the phone (crops.ts, slic.ts):
// EXIF-rotated, long side 768, then each crop padded to a gray square.
// Resizing differs slightly from a canvas.
import sharp from "sharp";
import { LONG_SIDE, PAD_RGB, gridCrops, overviewCrops } from "@/features/plate-scan/crops";
import { slicCrops, slicSampleSize } from "@/features/plate-scan/slic";

export type CropOptions = { grid: boolean; slic: boolean };

/** Raw RGB squares in the phone's order (overview first), ready for imageEncoder in ./clip.ts. */
export async function cropImages(photo: string | Buffer, { grid, slic }: CropOptions = { grid: true, slic: true }) {
  const { data, info } = await sharp(photo)
    .rotate()
    .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [r, g, b] = PAD_RGB;
  const regions = grid ? gridCrops(info.width, info.height) : overviewCrops(info.width, info.height);
  if (slic) {
    const { width, height } = slicSampleSize(info.width, info.height);
    const thumbnail = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
      .resize(width, height, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    regions.push(...slicCrops(thumbnail, width, height, info.width, info.height));
  }
  return Promise.all(
    regions.map(async (c) => {
      const square = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
        .extract({ left: c.sx, top: c.sy, width: c.sw, height: c.sh })
        .extend({ top: c.dy, bottom: c.size - c.sh - c.dy, left: c.dx, right: c.size - c.sw - c.dx, background: { r, g, b } })
        .raw()
        .toBuffer();
      return { data: new Uint8Array(square), width: c.size, height: c.size };
    }),
  );
}
