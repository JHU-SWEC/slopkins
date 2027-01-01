"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MAX_MEAL_PHOTO_BYTES, MEAL_PHOTO_BUCKET } from "@slopkins/core/ranking/photo";
import { shrinkPhoto } from "../photo";

export type MealPhoto = {
  /** Storage path once uploaded, for logAndRankMealAction. */
  path: string | null;
  /** Local preview of the picked photo. */
  preview: string | null;
  uploading: boolean;
  error: string | null;
  pick: (file: File) => void;
  remove: () => void;
  /** Let go of the photo without deleting it, once it's on a saved meal. */
  forget: () => void;
};

/**
 * State for the optional meal photo. Uploads straight to Supabase Storage as
 * soon as a photo is picked (going through the server would hit Next.js's
 * 1 MB form limit), so it's usually done by the time you tap Log. `onUploaded`
 * runs even if you've gone to another page by then.
 */
export function useMealPhoto(onUploaded?: (path: string) => void): MealPhoto {
  const [path, setPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the latest pick counts, if someone changes the photo mid-upload.
  const latest = useRef(0);

  // Free the preview's memory when it's replaced or the page goes away.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(file: File) {
    const attempt = ++latest.current;
    setError(null);
    setPath(null);
    setPreview(URL.createObjectURL(file));
    setUploading(true);

    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) {
      if (attempt === latest.current) {
        setUploading(false);
        setError("Log in to add a photo.");
      }
      return;
    }

    // Shrink on the device; fall back to the original if that fails.
    let body: Blob = file;
    let extension = file.type.split("/")[1] === "png" ? "png" : file.type.split("/")[1] === "webp" ? "webp" : "jpg";
    try {
      body = await shrinkPhoto(file);
      extension = "jpg";
    } catch {
      if (file.size > MAX_MEAL_PHOTO_BYTES || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        if (attempt === latest.current) {
          setUploading(false);
          setError("That photo couldn't be used. Try a JPG or PNG under 5 MB.");
        }
        return;
      }
    }

    const objectPath = `${userId}/${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(MEAL_PHOTO_BUCKET)
      .upload(objectPath, body, { contentType: extension === "jpg" ? "image/jpeg" : `image/${extension}` });
    if (attempt !== latest.current) return;
    setUploading(false);
    if (uploadError) {
      setError(
        /bucket not found/i.test(uploadError.message)
          ? "Photo uploads aren't set up yet."
          : "Photo upload failed. Check your connection and try again.",
      );
      return;
    }
    setPath(objectPath);
    onUploaded?.(objectPath);
  }

  function remove() {
    // Best effort: the photo isn't on any meal yet, so tidy it up.
    if (path) void createClient().storage.from(MEAL_PHOTO_BUCKET).remove([path]);
    forget();
  }

  function forget() {
    latest.current++;
    setPath(null);
    setPreview(null);
    setUploading(false);
    setError(null);
  }

  return { path, preview, uploading, error, pick, remove, forget };
}
