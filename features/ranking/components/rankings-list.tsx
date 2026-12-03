"use client";

import { useState } from "react";
import { mealDate, mealTitle, plateName } from "../format";
import type { RankedPlate } from "../types";
import { EmptyState } from "@/lib/ui";
import { LIST_BOX, LIST_ROW, ListCount, PlateThumb } from "./list-row";
import { SerifScore } from "./score-circle";

type Order = "best" | "worst";

/**
 * The profile's Rankings tab: every ranked plate as one numbered list, like
 * Beli's, with a Best | Worst switch. A plate's number is always its spot on
 * the list (#1 = best), whichever way it's shown. Activity is the separate tab
 * for posts in time order.
 *
 * `plates` is the whole list from getRankedPlates (best first, with ranks), not
 * the profile's posts, which stop at the 30 newest.
 */
export function RankingsList({ plates, isOwner }: { plates: RankedPlate[]; isOwner: boolean }) {
  const [order, setOrder] = useState<Order>("best");

  if (plates.length === 0) {
    return isOwner ? (
      <EmptyState action={{ label: "Log a meal", href: "/dining" }}>Plates you rank will show up here, best first.</EmptyState>
    ) : (
      <EmptyState>No plates ranked yet.</EmptyState>
    );
  }

  const shown = order === "best" ? plates : [...plates].reverse();

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <ListCount count={plates.length} one="plate" many="plates" />
        {/* A quiet text sort, like Letterboxd's or Spotify's: tap to flip the order. */}
        {plates.length > 1 && (
          <button
            type="button"
            onClick={() => setOrder(order === "best" ? "worst" : "best")}
            aria-label={`Showing ${order === "best" ? "best" : "worst"} first. Show ${order === "best" ? "worst" : "best"} first`}
            className="-mr-1 flex items-center gap-1.5 rounded-md px-1 py-1 text-sm text-gray-500 transition hover:text-gray-800"
          >
            <span>
              <span className="text-gray-700">{order === "best" ? "Best" : "Worst"}</span> first
            </span>
            {/* Up/down arrows; the one pointing the current way is darker. */}
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5" className={order === "worst" ? "text-gray-800" : "text-gray-300"} />
              <path d="M11 3v10M8.5 10.5 11 13l2.5-2.5" className={order === "best" ? "text-gray-800" : "text-gray-300"} />
            </svg>
          </button>
        )}
      </div>
      {/* One joined box: it's a single list, unlike Activity's separate posts. */}
      <ol className={LIST_BOX}>
        {shown.map((plate) => (
          <li
            key={plate.meal_id}
            // The guided tour points at your #1 plate.
            data-tour={isOwner && plate.rank === 1 ? "my-list" : undefined}
            className={LIST_ROW}
          >
            {/* A quiet number; the plate's name and score carry the row. */}
            <span className="w-6 shrink-0 self-start pt-1.5 text-[13px] tabular-nums text-gray-400">{plate.rank}</span>
            <PlateThumb photoPath={plate.photo_path} />
            <span className="min-w-0 flex-1">
              <span className="block font-serif text-[1.14rem] leading-[1.15] text-pretty">{plateName(plate.dish_names)}</span>
              <span className="mt-1 block truncate text-[13px] text-gray-500">
                {mealTitle(plate)} · {mealDate(plate.created_at)}
              </span>
            </span>
            <SerifScore score={plate.score} sentiment={plate.sentiment} className="text-[1.32rem]" />
          </li>
        ))}
      </ol>
    </>
  );
}
