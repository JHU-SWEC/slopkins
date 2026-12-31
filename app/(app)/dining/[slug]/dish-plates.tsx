"use client";

import { useEffect, useState } from "react";
import { RankedTodayList } from "@/features/ranking/components/ranked-today";
import { createClient } from "@/lib/supabase/client";
import { getTopPlatesWithDish, type TodayPlate } from "@slopkins/core/ranking/queries";

const SHOWN = 3;

/** Each dish's plates once read, kept for the visit (the sheet unmounts on close). */
const loaded = new Map<number, TodayPlate[]>();

/**
 * The best-liked plates a dish was on, in the dish sheet: what people ate it
 * with when it was good. Read as the viewer (blocks and reports apply) the
 * first time each dish's sheet opens. Nothing shows while loading, on an
 * error (tried again next open), or when no plate is visible.
 */
export function DishPlates({ foodId }: { foodId: number }) {
  const [plates, setPlates] = useState<{ foodId: number; plates: TodayPlate[] } | null>(null);
  const shown = loaded.get(foodId) ?? (plates?.foodId === foodId ? plates.plates : undefined);

  useEffect(() => {
    if (loaded.has(foodId)) return;
    let cancelled = false;
    getTopPlatesWithDish(createClient(), foodId, SHOWN, { orThrow: true }).then(
      (result) => {
        loaded.set(foodId, result);
        if (!cancelled) setPlates({ foodId, plates: result });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [foodId]);

  if (!shown?.length) return null;
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-[13px] font-medium text-gray-500">Best plates with it</h3>
      <RankedTodayList plates={shown} />
    </section>
  );
}
