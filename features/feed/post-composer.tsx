"use client";

import { useState, useTransition } from "react";
import { MAX_NOTES } from "@slopkins/core/feed/writes";
import { PhotoButton } from "@/features/ranking/components/photo-button";
import { useMealPhoto } from "@/features/ranking/components/use-meal-photo";
import { button } from "@/lib/ui";
import { createTextPostAction } from "./actions";

/**
 * "What's on your mind?" at the top of the feed: post some text, and maybe a
 * photo, without logging a meal. The photo uploads as soon as it's picked,
 * like on the rank flow, so it's usually ready by the time you tap Post.
 */
export function PostComposer() {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [posting, startPosting] = useTransition();
  const photo = useMealPhoto();

  const ready = (text.trim().length > 0 || photo.path !== null) && !photo.uploading && !posting;
  // Post shows once you start writing or add a photo.
  const open = text.length > 0 || photo.preview !== null;

  function post() {
    if (!ready) return;
    setError(null);
    startPosting(async () => {
      const result = await createTextPostAction(text, photo.path);
      if (result.error) return setError(result.error);
      setText("");
      photo.forget(); // it's on the post now; don't delete it
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        post();
      }}
      className="mt-4 border-b border-gray-200 pb-4 md:mt-6"
      aria-label="New post"
    >
      <textarea
        aria-label="New post"
        rows={open ? 3 : 1}
        maxLength={MAX_NOTES}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) post();
        }}
        disabled={posting}
        placeholder="What's on your mind?"
        className="block w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-base text-gray-900 placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 sm:text-sm"
      />

      {photo.preview && (
        <div className="mt-3 flex items-center gap-3">
          {/* A local blob: URL, so a plain img rather than next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.preview}
            alt="Your photo"
            className={`size-16 shrink-0 rounded-xl object-cover ${photo.uploading ? "opacity-60" : ""}`}
          />
          <p className="min-w-0 flex-1 text-sm text-gray-600">
            {photo.uploading ? "Uploading photo…" : photo.path ? "Photo added" : "Photo not added"}
          </p>
          <button
            type="button"
            onClick={photo.remove}
            disabled={posting}
            className="py-1 text-sm font-semibold text-gray-500 disabled:opacity-40"
          >
            Remove
          </button>
        </div>
      )}

      {(error || photo.error) && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error ?? photo.error}
        </p>
      )}

      {open && (
        <div className="mt-3 flex items-center gap-3">
          <PhotoButton photo={photo} disabled={posting} />
          {text.length >= MAX_NOTES - 50 && (
            <span className="text-xs text-gray-400 tabular-nums">{MAX_NOTES - text.length} left</span>
          )}
          <button type="submit" disabled={!ready} className={`ml-auto ${button("primary", { size: "sm" })}`}>
            {posting ? "Posting…" : "Post"}
          </button>
        </div>
      )}
    </form>
  );
}
