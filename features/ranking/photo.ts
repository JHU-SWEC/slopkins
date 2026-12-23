import { LONGEST_SIDE, mealPhotoSrc as mealPhotoSrcAt, QUALITY } from "@slopkins/core/ranking/photo";

export { MAX_MEAL_PHOTO_BYTES, MEAL_PHOTO_BUCKET, MEAL_PHOTO_PATH } from "@slopkins/core/ranking/photo";

/** Public URL for a stored meal photo. */
export function mealPhotoSrc(path: string): string {
  return mealPhotoSrcAt(process.env.NEXT_PUBLIC_SUPABASE_URL!, path);
}

/**
 * Shrinks a photo on the device before upload: JPEG, longest side 1600px,
 * turned the right way up (phones store rotation as metadata). Browser only.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas isn't available");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't encode the photo"))),
        "image/jpeg",
        QUALITY,
      ),
    );
  } finally {
    bitmap.close();
  }
}
