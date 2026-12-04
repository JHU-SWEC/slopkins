"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The menu's sort, as one quiet word with a chevron ("Best first ▾"), like the
 * day picker beside it. Opens a small list to its left, so the controls to its
 * right never move; the current choice has a check.
 */
export function SortMenu<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.key === value) ?? options[0];

  // Close on a tap outside or Escape.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Order dishes by: ${current.label}`}
        className={`flex items-center gap-1 text-sm transition hover:text-foreground ${
          value === options[0].key ? "text-gray-500" : "text-foreground"
        }`}
      >
        {current.label}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Order dishes by"
          className="absolute right-0 top-full z-40 mt-2 w-48 rounded-xl border border-gray-200 bg-background p-1.5 shadow-[0_8px_24px_rgb(0_0_0/0.08)]"
        >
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
        </div>
      )}
    </div>
  );
}
