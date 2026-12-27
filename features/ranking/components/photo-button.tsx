"use client";

import { useRef } from "react";
import type { MealPhoto } from "./use-meal-photo";

/** "Add a photo" (camera or library on phones), or change it. */
export function PhotoButton({ photo, disabled = false }: { photo: MealPhoto; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const label = photo.uploading ? "Uploading photo" : photo.preview ? "Change photo" : "Add a photo";
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) photo.pick(file);
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled || photo.uploading}
        aria-label={label}
        title={label}
        className="grid h-10 w-14 place-items-center rounded-full border border-gray-300 text-gray-500 transition hover:bg-gray-100 hover:text-foreground disabled:opacity-50"
      >
        <PhotoPlusIcon />
      </button>
    </>
  );
}

function PhotoPlusIcon() {
  return (
    <svg viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
      <rect x="17.5" y="2.5" width="15" height="13" rx="2" />
      <rect x="20.5" y="6.5" width="15" height="13" rx="2" fill="var(--background)" />
      <circle cx="24.5" cy="10.5" r="1.25" />
      <path d="m22.5 17 3.5-3.5 2.5 2 2.5-3 3.5 4.5" />
      <path d="M5 7v10M0 12h10" />
    </svg>
  );
}
