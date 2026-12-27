// Meal photos live in Supabase Storage's public "meal-photos" bucket, at
// "<user id>/<timestamp>.jpg". meals.photo_path holds that path.

export const MEAL_PHOTO_BUCKET = "meal-photos";
export const MAX_MEAL_PHOTO_BYTES = 5 * 1024 * 1024; // same limit as the bucket

/** What the server accepts as a photo path. */
export const MEAL_PHOTO_PATH = /^[0-9a-f-]{36}\/\d+\.(jpg|png|webp)$/;

// Phone photos are 3–12 MB; this keeps uploads around 200–400 KB.
export const LONGEST_SIDE = 1600;
export const QUALITY = 0.82;

/** Public URL for a stored meal photo. */
export function mealPhotoSrc(supabaseUrl: string, path: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${MEAL_PHOTO_BUCKET}/${path}`;
}
