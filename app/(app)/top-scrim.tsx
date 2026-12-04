"use client";

import { useEffect, useState } from "react";

/**
 * Phones: a soft fade at the top of the screen, behind the bell and settings
 * buttons, once the page is scrolled, so text passing under them (a menu's
 * tabs, a feed caption) fades out instead of colliding with the icons. Hidden
 * at the very top, where it would only dim the page's title.
 */
export function TopScrim() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <div
      aria-hidden="true"
      // Under the buttons (z-50) and sticky pills like "Top of menu" (z-30); above the page.
      className={`pointer-events-none fixed inset-x-0 top-0 z-20 h-16 bg-linear-to-b from-background from-55% to-transparent transition-opacity duration-200 md:hidden ${
        scrolled ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
