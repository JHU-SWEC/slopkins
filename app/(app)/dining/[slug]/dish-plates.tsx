"use client";

import { useEffect, useState } from "react";
import { RankedTodayList } from "@/features/ranking/components/ranked-today";
import { ChevronDownIcon } from "@/lib/icons";
import { createClient } from "@/lib/supabase/client";
import { getTopPlatesWithDish, type TodayPlate } from "@slopkins/core/ranking/queries";

const SHOWN = 3;

/** Each dish's plates once read, kept for the visit (the sheet unmounts on close). */
const loaded = new Map<number, TodayPlate[]>();
/** Opened once, it starts open on the next dish too, until the page reloads. */
let startOpen = false;

/**
 * Photos of the best-liked plates a dish was on, in the dish sheet: what it
 * looks like on a plate, and what people ate it with when it was good. Closed by default so the sheet stays short; the
 * plates are read (as the viewer, so blocks and reports apply) only once
 * it's opened.
 */
export function DishPlates({ foodId }: { foodId: number }) {
  const [open, setOpen] = useState(startOpen);
  const [result, setResult] = useState<{ foodId: number; plates: TodayPlate[] | "error" } | null>(null);
  const shown = loaded.get(foodId) ?? (result?.foodId === foodId ? result.plates : undefined);

  useEffect(() => {
    if (!open || loaded.has(foodId)) return;
    let cancelled = false;
    getTopPlatesWithDish(createClient(), foodId, SHOWN, { orThrow: true }).then(
      (plates) => {
        loaded.set(foodId, plates);
        if (!cancelled) setResult({ foodId, plates });
      },
      () => {
        if (!cancelled) setResult({ foodId, plates: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, foodId]);

  return (
    <details
      open={open}
      onToggle={(event) => {
        const now = event.currentTarget.open;
        startOpen = now;
        setOpen(now);
        // An error is tried again on the next open.
        if (now && result?.plates === "error") setResult(null);
      }}
      className="group mt-4 border-y border-gray-200"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-[15px] focus-visible:outline-2 focus-visible:outline-slopkins-blue [&::-webkit-details-marker]:hidden">
        Best plates with it
        <ChevronDownIcon className="size-4 shrink-0 text-gray-500 group-open:rotate-180 motion-safe:transition-transform" strokeWidth={1.75} />
      </summary>
      {/* A list's own bottom border stands in for the dropdown's, so there's one line, not two. */}
      <div className={Array.isArray(shown) && shown.length > 0 ? "-mb-px" : "pb-3"}>
        {shown === undefined ? (
          <p className="text-[13px] text-gray-500">Loading…</p>
        ) : shown === "error" ? (
          <p className="text-[13px] text-gray-500">Couldn&apos;t load photos. Close and open to try again.</p>
        ) : shown.length === 0 ? (
          <p className="text-[13px] text-gray-500">No photos of it yet.</p>
        ) : (
          <RankedTodayList plates={shown} />
        )}
      </div>
    </details>
  );
}
