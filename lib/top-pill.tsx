"use client";

import type { ReactNode } from "react";
import { ArrowUpIcon } from "./icons";

/**
 * A quiet "↑" pill at the top of a column: back to the top of the menu, or new
 * posts. Sticky, so it centers over the column (not the window) and stays
 * clear of whatever is at the bottom.
 */
export function TopPill({ shown, onClick, children }: { shown: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <div className="pointer-events-none sticky top-4 z-30 flex h-0 justify-center">
      <button
        type="button"
        onClick={onClick}
        tabIndex={shown ? 0 : -1}
        aria-hidden={!shown}
        className={`flex h-8 items-center gap-1 rounded-full border border-gray-200 bg-background/90 pl-2.5 pr-3 text-[13px] text-gray-600 shadow-[0_2px_8px_rgb(0_0_0/0.08)] backdrop-blur transition duration-300 hover:text-foreground motion-reduce:transition-none ${
          shown ? "pointer-events-auto translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
        }`}
      >
        <ArrowUpIcon />
        {children}
      </button>
    </div>
  );
}
