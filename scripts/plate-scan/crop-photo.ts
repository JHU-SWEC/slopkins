// A plate photo cut into the scanner's crops, for the Node scripts.
import sharp from "sharp";
import { LONG_SIDE, PAD_RGB, plateCrops } from "@/features/plate-scan/crops";

/**
 * Same geometry as the phone (crops.ts): EXIF-rotated, long side 768, then
 * each crop padded to a gray square. Resizing differs slightly from a canvas.
 * Raw RGB, ready for imageEncoder in ./clip.ts.
 */
export async function cropImages(photo: string | Buffer) {
  const { data, info } = await sharp(photo)
    .rotate()
    .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [r, g, b] = PAD_RGB;
  return Promise.all(
    plateCrops(info.width, info.height).map(async (c) => {
      const square = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
        .extract({ left: c.sx, top: c.sy, width: c.sw, height: c.sh })
        .extend({ top: c.dy, bottom: c.size - c.sh - c.dy, left: c.dx, right: c.size - c.sw - c.dx, background: { r, g, b } })
        .raw()
        .toBuffer();
      return { data: new Uint8Array(square), width: c.size, height: c.size };
    }),
  );
}
