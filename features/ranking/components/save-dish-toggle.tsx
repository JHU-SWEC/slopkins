"use client";

import { useState, useTransition } from "react";
import type { DishList } from "@slopkins/core/ranking/dish-lists";
import { BookmarkIcon, FavoriteIcon } from "@/lib/icons";
import { setSavedAction } from "../actions";

const LOOK = {
  "want-to-try": {
    Icon: BookmarkIcon,
    label: (name: string, on: boolean) => (on ? `Remove ${name} from want to try` : `Save ${name} to want to try`),
    title: (on: boolean) => (on ? "On your Want to try list" : "Save to Want to try"),
    hover: "hover:bg-spirit-blue/10",
    on: "text-slopkins-blue",
    off: "text-gray-300 hover:text-spirit-blue",
  },
  favorites: {
    Icon: FavoriteIcon,
    label: (name: string, on: boolean) => (on ? `Remove ${name} from favorites` : `Favorite ${name}`),
    title: (on: boolean) =>
      on ? "Favorite: you'll be notified when it's on the menu" : "Favorite: get notified when it's on the menu",
    hover: "hover:bg-rose-500/10",
    on: "text-rose-500",
    off: "text-gray-300 hover:text-rose-500",
  },
} as const;

/**
 * The bookmark (Want to try) or heart (favorites) for a dish on a menu. The
 * menu owns the state (a dish can be listed twice: under Mains and under its
 * station), so this flips it right away and flips it back if the save fails.
 */
export function SaveDishToggle({
  list,
  hallSlug,
  menuTypeSlug,
  date,
  foodId,
  name,
  on,
  onChange,
}: {
  list: DishList;
  hallSlug: string;
  menuTypeSlug: string;
  date: string;
  foodId: number;
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const look = LOOK[list];

  function toggle() {
    const next = !on;
    onChange(next);
    setError(null);
    startTransition(async () => {
      const result = await setSavedAction(list, { hallSlug, menuTypeSlug, date, foodId, save: next });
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
      aria-pressed={on}
      aria-label={look.label(name, on)}
      title={error ?? look.title(on)}
      className={`rounded-full p-1.5 transition ${look.hover} ${error ? "text-red-500" : on ? look.on : look.off}`}
    >
      <look.Icon filled={on} />
    </button>
  );
}
