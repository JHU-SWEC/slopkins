"use client";

import { useEffect } from "react";
import { LAST_HALL_COOKIE } from "../last-hall";

/** Remembers the hall you opened, so the Menus tab (/dining) comes back to it. */
export function RememberHall({ slug }: { slug: string }) {
  useEffect(() => {
    document.cookie = `${LAST_HALL_COOKIE}=${slug}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
  }, [slug]);
  return null;
}
