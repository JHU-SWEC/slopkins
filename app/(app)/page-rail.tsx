"use client";

import { usePathname } from "next/navigation";
import { HallMealLogInstructions, useMealLogGuide } from "./meal-log-guide";

/**
 * The layout's right-hand column (best right now), except where the page fills
 * that spot itself or wants none: a hall's menu puts your plate there, the
 * Menus overview (/dining) already lists each hall's top dish, and the rank
 * flow stays focused. The column's space is kept either way, so the main
 * column never moves.
 */
export function PageRail({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { active } = useMealLogGuide();
  if (pathname.startsWith("/dining/") || pathname.startsWith("/rank")) return null;
  if (pathname === "/dining" && active) {
    return (
      <aside data-meal-guide="hall" className="sticky top-8 flex items-start gap-2 rounded-xl border border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))] p-4">
        <HallMealLogInstructions />
      </aside>
    );
  }
  if (pathname === "/dining") return null;
  return children;
}
