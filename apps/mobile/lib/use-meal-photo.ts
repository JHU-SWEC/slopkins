import { useRef, useState } from "react";
import { messageOf } from "./api";
import { tell } from "./alerts";
import { choosePhoto, discardPhoto, takePhoto, uploadMealPhoto, type PickedPhoto } from "./photo";

/**
 * A plate's photo. It starts uploading as soon as it's picked, so it's usually
 * done by the time the plate is ranked; `finish` waits for it, trying again if
 * it failed.
 */
export function useMealPhoto(userId: string, path: string | null, onChange: (path: string | null) => void) {
  const [local, setLocal] = useState<PickedPhoto | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "failed">("idle");
  // Only the last photo picked counts.
  const current = useRef<{ photo: PickedPhoto; upload: Promise<string> } | null>(null);

  function start(photo: PickedPhoto) {
    const upload = uploadMealPhoto(photo, userId);
    const attempt = { photo, upload };
    current.current = attempt;
    setStatus("uploading");
    upload.then(
      (uploaded) => {
        if (current.current !== attempt) return discardPhoto(uploaded);
        onChange(uploaded);
        setStatus("idle");
      },
      () => {
        if (current.current === attempt) setStatus("failed");
      },
    );
    return upload;
  }

  async function pick(from: "camera" | "library") {
    try {
      const photo = await (from === "camera" ? takePhoto() : choosePhoto());
      if (!photo) return;
      remove();
      setLocal(photo);
      void start(photo);
    } catch (error) {
      tell("Couldn't use that photo", messageOf(error, "Please try another one."));
    }
  }

  function remove() {
    current.current = null;
    if (path) discardPhoto(path);
    onChange(null);
    setLocal(null);
    setStatus("idle");
  }

  async function finish(): Promise<string | null> {
    if (!current.current) return path;
    return status === "failed" ? start(current.current.photo) : current.current.upload;
  }

  return { local, path, status, pick, remove, finish };
}

export type MealPhoto = ReturnType<typeof useMealPhoto>;
