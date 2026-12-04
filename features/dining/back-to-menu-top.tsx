"use client";

import { useEffect, useState } from "react";

/** Where the pill goes: the hall tabs at the top of the page (HallHeading). */
const TARGET = "menu-top";

/**
 * A quiet pill at the top of the menu column, there only once you're
 * partway down a menu: back up to the hall's name, meal tabs and search. Sticky inside
 * the dining layout, so it centers over the column (not the window) and
 * stays clear of the plate bar at the bottom.
 */
export function BackToMenuTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => {
      const target = document.getElementById(TARGET);
      // Shown once the hall's name and meal tabs are well out of sight (half a
      // screen above you), so it works on short menus like the BLC's too.
      setShown(target ? target.getBoundingClientRect().top < -window.innerHeight * 0.5 : false);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  function toMenuTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(TARGET)?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <div className="pointer-events-none sticky top-4 z-30 flex h-0 justify-center">
      <button
        type="button"
        onClick={toMenuTop}
        tabIndex={shown ? 0 : -1}
        aria-hidden={!shown}
        className={`flex h-8 items-center gap-1 rounded-full border border-gray-200 bg-background/90 pl-2.5 pr-3 text-[13px] text-gray-600 shadow-[0_2px_8px_rgb(0_0_0/0.08)] backdrop-blur transition duration-300 hover:text-foreground motion-reduce:transition-none ${
          shown ? "pointer-events-auto translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
        Top of menu
      </button>
    </div>
  );
}
