"use client";

import { usePathname } from "next/navigation";

/**
 * The layout's right-hand column (Today's menu), except where the page fills
 * that spot itself or wants none: Menus puts your plate there, and the rank
 * flow stays focused. The column's space is kept either way, so the main
 * column never moves.
 */
export function PageRail({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/dining") || pathname.startsWith("/rank")) return null;
  return children;
}
