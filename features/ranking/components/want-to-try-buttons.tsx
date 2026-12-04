"use client";

import { useState, useTransition } from "react";
import { removeSavedPlate } from "@/features/feed/actions";
import { removeFavoriteAction, removeWantToTryAction, setWantToTryAction } from "../actions";

/** Bookmark outline, filled when saved. */
function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
      <path d="M8.5 3h7A2.5 2.5 0 0 1 18 5.5V20.2a.6.6 0 0 1-.95.5L12 17l-5.05 3.7a.6.6 0 0 1-.95-.5V5.5A2.5 2.5 0 0 1 8.5 3Z" />
    </svg>
  );
}

/**
 * The bookmark next to a dish on a menu. The menu owns the saved state (a dish
 * can be listed twice: under Mains and under its station), so this flips it
 * right away and flips it back if the save fails.
 */
export function WantToTryToggle({
  hallSlug,
  menuTypeSlug,
  date,
  foodId,
  name,
  saved,
  onChange,
}: {
  hallSlug: string;
  menuTypeSlug: string;
  date: string;
  foodId: number;
  name: string;
  saved: boolean;
  onChange: (saved: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    const next = !saved;
    onChange(next);
    setError(null);
    startTransition(async () => {
      const result = await setWantToTryAction({ hallSlug, menuTypeSlug, date, foodId, save: next });
      if (result.error) {
        onChange(!next);
        setError(result.error);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from want to try` : `Save ${name} to want to try`}
      title={error ?? (saved ? "On your Want to try list" : "Save to Want to try")}
      className={`rounded-full p-1.5 transition hover:bg-spirit-blue/10 ${
        error ? "text-red-500" : saved ? "text-slopkins-blue" : "text-gray-300 hover:text-spirit-blue"
      }`}
    >
      <BookmarkIcon filled={saved} />
    </button>
  );
}

// A quiet × at the end of a Want to Try row; dims while removing.
const REMOVE_BUTTON =
  "grid size-8 shrink-0 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40";

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

/** "Remove" (×) on the profile's Want to try list. */
export function RemoveWantToTry({ dishId, name, onRemoved }: { dishId: number; name: string; onRemoved?: (total?: number) => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => {
        const result = await removeWantToTryAction(dishId);
        if (!result.error) onRemoved?.(result.total);
      })}
      aria-label={`Remove ${name} from want to try`}
      title="Remove"
      className={REMOVE_BUTTON}
    >
      <CloseIcon />
    </button>
  );
}

/** "Remove" (×) on the profile's Favorites list. */
export function RemoveFavorite({ dishId, name }: { dishId: number; name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => void (await removeFavoriteAction(dishId)))}
      aria-label={`Remove ${name} from favorites`}
      title="Remove"
      className={REMOVE_BUTTON}
    >
      <CloseIcon />
    </button>
  );
}

/** "Remove" (×) on a plate saved from someone's post. */
export function RemoveSavedPlate({ plateId, onRemoved }: { plateId: number; onRemoved?: (total?: number) => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => {
        const result = await removeSavedPlate(plateId);
        if (!result.error) onRemoved?.(result.total);
      })}
      aria-label="Remove this plate from want to try"
      title="Remove"
      className={REMOVE_BUTTON}
    >
      <CloseIcon />
    </button>
  );
}
