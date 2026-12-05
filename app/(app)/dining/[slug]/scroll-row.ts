"use client";

import { useEffect, useRef } from "react";

/**
 * For a row that scrolls sideways on phones (the halls, a hall's meals or
 * stalls): keeps the current item in view, so landing on the last hall or
 * stall doesn't leave it cut off at the edge. Put `data-current` on that item.
 */
export function useCurrentInView<T extends HTMLElement>(current: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const row = ref.current;
    const item = row?.querySelector<HTMLElement>("[data-current]");
    if (!row || !item) return;
    const pad = parseFloat(getComputedStyle(row).paddingLeft) || 0;
    const left = item.offsetLeft - row.offsetLeft;
    const right = left + item.offsetWidth;
    if (left - pad < row.scrollLeft) row.scrollTo({ left: left - pad });
    else if (right + pad > row.scrollLeft + row.clientWidth) row.scrollTo({ left: right + pad - row.clientWidth });
  }, [current]);
  return ref;
}

/** Fades a sideways row's right edge (its padding's width) on phones, a hint that it scrolls. */
export const ROW_FADE = "[mask-image:linear-gradient(to_right,black_calc(100%-1rem),transparent)] md:[mask-image:none]";
