"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MAX_MEAL_PHOTO_BYTES, MEAL_PHOTO_BUCKET, shrinkPhoto } from "../photo";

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
 * 1 MB form limit), so it's usually done by the time you tap Log.
 */
export function useMealPhoto(): MealPhoto {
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

// "Add a photo" for the Your meal dialog. On phones and tablets (a coarse
// pointer) there are two buttons: Take photo opens the camera directly
// (capture="environment", the back camera) and Choose photo opens the
// library. Computers have no camera flow for file inputs, so they get one
// button that opens the file picker.
export function MealPhotoPicker({ photo, disabled = false }: { photo: MealPhoto; disabled?: boolean }) {
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // lets you pick the same photo again
    if (file) photo.pick(file);
  }

  const hiddenInput = "sr-only";
  const secondary = "py-1 font-semibold disabled:opacity-40";
  const bigButton =
    "flex min-h-12 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-dashed border-gray-200 px-3 py-3 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-40";

  return (
    <div className="mb-3">
      <input
        ref={library}
        type="file"
        accept="image/*"
        className={hiddenInput}
        tabIndex={-1}
        aria-hidden
        onChange={onFile}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className={hiddenInput}
        tabIndex={-1}
        aria-hidden
        onChange={onFile}
      />

      {photo.preview ? (
        <div className="flex items-center gap-3">
          {/* A local blob: URL, so a plain img rather than next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.preview}
            alt="Your meal photo"
            className={`size-16 shrink-0 rounded-xl object-cover ${photo.uploading ? "opacity-60" : ""}`}
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium text-gray-700">
              {photo.uploading ? "Uploading photo…" : photo.path ? "Photo added" : "Photo not added"}
            </p>
            <div className="mt-1 flex gap-4">
              <button
                type="button"
                onClick={() => camera.current?.click()}
                disabled={disabled}
                className={`${secondary} hidden text-brand pointer-coarse:block`}
              >
                Retake
              </button>
              <button
                type="button"
                onClick={() => library.current?.click()}
                disabled={disabled}
                className={`${secondary} text-brand`}
              >
                Change
              </button>
              <button
                type="button"
                onClick={photo.remove}
                disabled={disabled}
                className={`${secondary} text-gray-500`}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Phones and tablets: camera or library. */}
          <div className="hidden gap-2 pointer-coarse:flex">
            <button
              type="button"
              onClick={() => camera.current?.click()}
              disabled={disabled}
              className={`${bigButton} flex-1`}
            >
              <CameraIcon />
              Take photo
            </button>
            <button
              type="button"
              onClick={() => library.current?.click()}
              disabled={disabled}
              className={`${bigButton} flex-1`}
            >
              <LibraryIcon />
              Choose photo
            </button>
          </div>
          {/* Computers: the file picker. */}
          <button
            type="button"
            onClick={() => library.current?.click()}
            disabled={disabled}
            className={`${bigButton} w-full pointer-coarse:hidden`}
          >
            <CameraIcon />
            Add a photo <span className="font-normal text-gray-400">(optional)</span>
          </button>
        </>
      )}

      {photo.error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {photo.error}
        </p>
      )}
    </div>
  );
}

function CameraIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m21 16-5-5-9 9" />
    </svg>
  );
}
