"use client";

import { useState, useTransition } from "react";
import { setFavoriteAction } from "../actions";

/** Heart outline, filled when it's a favorite. */
function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
      <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z" />
    </svg>
  );
}

/**
 * The heart next to a dish on a menu: you get a notification on days it's
 * served. Like the Want to try bookmark, the menu owns the state (a dish can
 * be listed twice), so this flips it right away and back if the save fails.
 */
export function FavoriteToggle({
  hallSlug,
  menuTypeSlug,
  date,
  foodId,
  name,
  favorite,
  onChange,
  tourTarget,
}: {
  hallSlug: string;
  menuTypeSlug: string;
  date: string;
  foodId: number;
  name: string;
  favorite: boolean;
  onChange: (favorite: boolean) => void;
  /** data-tour, so the guided tour can point at one heart. */
  tourTarget?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    const next = !favorite;
    onChange(next);
    setError(null);
    startTransition(async () => {
      const result = await setFavoriteAction({ hallSlug, menuTypeSlug, date, foodId, favorite: next });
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
      data-tour={tourTarget}
      aria-pressed={favorite}
      aria-label={favorite ? `Remove ${name} from favorites` : `Favorite ${name}`}
      title={error ?? (favorite ? "Favorite: you'll be notified when it's on the menu" : "Favorite: get notified when it's on the menu")}
      className={`rounded-full p-1.5 transition hover:bg-rose-500/10 ${
        error ? "text-red-500" : favorite ? "text-rose-500" : "text-gray-300 hover:text-rose-500"
      }`}
    >
      <HeartIcon filled={favorite} />
    </button>
  );
}
