"use client";

import { usePathname } from "next/navigation";

/**
 * The layout's right-hand column (Today's menu), except where the page fills
 * that spot itself or wants none: a hall's menu puts your plate there, and
 * the rank flow stays focused. The Menus overview (/dining) keeps it: no
 * plate yet, so the top dishes help you pick a hall. The column's space is kept either way, so the main
 * column never moves.
 */
export function PageRail({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/dining/") || pathname.startsWith("/rank")) return null;
  return children;
}
