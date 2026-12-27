"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ActionSlot } from "./action-count";
import { setLiked } from "./actions";
import { publishPostMutation } from "./post-mutation";
import { LikeIcon } from "@/lib/icons";

// Heart and like count under a feed post. Flips the moment you tap it, then
// the server catches up (same pattern as FollowButton).
export function LikeButton({ mealId, liked, likes }: { mealId: number; liked: boolean; likes: number }) {
  const [shown, setShown] = useOptimistic({ liked, likes });
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function toggle() {
    const next = !shown.liked;
    setError("");
    startTransition(async () => {
      setShown({ liked: next, likes: shown.likes + (next ? 1 : -1) });
      const result = await setLiked(mealId, next);
      publishPostMutation(mealId, result);
      if (result.error) setError(result.error);
    });
  }

  const countLabel = shown.likes > 0 ? ` (${shown.likes} ${shown.likes === 1 ? "like" : "likes"})` : "";

  return (
    <div className="flex items-center">
      <ActionSlot count={shown.likes}>
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          aria-pressed={shown.liked}
          aria-label={(shown.liked ? "Unlike" : "Like") + countLabel}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-gray-100 ${
            shown.liked ? "text-rose-500" : "text-gray-500 hover:text-gray-700"
          }`}
        >
          <LikeIcon filled={shown.liked} />
        </button>
      </ActionSlot>
      {error && (
        <span role="alert" className="ml-3 text-xs text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
