"use client";

import { useRef, useState } from "react";
import { useDismiss } from "@/lib/use-dismiss";

/**
 * Macros, as one quiet word like the day picker ("Today ▾"): a setting, so it
 * never outweighs the menu. Off: gray "Macros" turns them on (calories on each
 * dish). On: the word goes ink with a ▾ and opens a small menu under it, to
 * order the menu by a nutrient (the current one checked) or hide macros.
 * Everything happens where you tapped, and the word keeps its place.
 */
export function MacrosMenu<K extends string>({
  on,
  onToggle,
  options,
  value,
  onChange,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useDismiss(open, box, () => setOpen(false));

  if (!on) {
    return (
      <button
        type="button"
        onClick={() => onToggle(true)}
        aria-pressed={false}
        // -my-3 py-3: a 44px-tall tap target that takes no more room than the text.
        className="-my-3 shrink-0 py-3 text-sm text-gray-500 transition hover:text-foreground"
      >
        Macros
      </button>
    );
  }

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="-my-3 flex items-center gap-1 py-3 text-sm text-foreground transition hover:opacity-70"
      >
        Macros
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Macros"
          className="absolute right-0 top-full z-40 mt-2 w-48 rounded-xl border border-gray-200 bg-background p-1.5 shadow-[0_8px_24px_rgb(0_0_0/0.08)]"
        >
          <p className="px-3 pb-1 pt-1.5 text-[12px] text-gray-400">Order by</p>
          {options.map((option) => {
            const selected = option.key === value;
            return (
              <button
                key={option.key}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(option.key);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-gray-100 ${
                  selected ? "text-foreground" : "text-gray-600"
                }`}
              >
                {option.label}
                {selected && (
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
                    <path d="m3.5 8.5 3 3 6-7" />
                  </svg>
                )}
              </button>
            );
          })}
          <div className="mx-3 my-1 border-t border-gray-200" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onToggle(false);
            }}
            className="flex w-full rounded-lg px-3 py-2 text-left text-sm text-gray-600 transition hover:bg-gray-100"
          >
            Hide macros
          </button>
        </div>
      )}
    </div>
  );
}
