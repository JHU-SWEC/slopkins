"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export type MenuDay = {
  date: string; // YYYY-MM-DD
  href: string;
  /** "Today", "Tomorrow", or e.g. "Saturday, Dec 6". */
  label: string;
};

/**
 * The day you're looking at, as one quiet word in the menu's status line
 * ("Today ▾"). Tapping it lists the coming week. Picking a day navigates in a
 * transition, so the control says it's loading until the new menu arrives;
 * `onLeave` lets the menu dim meanwhile.
 */
export function DayMenu({ days, date, onLeave }: { days: MenuDay[]; date: string; onLeave?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<MenuDay | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const current = days.find((day) => day.date === date) ?? days[0];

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

  function go(day: MenuDay) {
    setOpen(false);
    if (day.date === date) return;
    setPicked(day);
    onLeave?.();
    startTransition(() => router.push(day.href, { scroll: false }));
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`flex items-center gap-1 text-sm transition hover:text-foreground ${
          pending ? "animate-pulse text-foreground" : date === days[0].date ? "text-gray-500" : "text-foreground"
        }`}
      >
        {pending && picked ? `Loading ${picked.label}…` : current.label}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute left-0 top-full z-40 mt-2 w-56 rounded-xl border border-gray-200 bg-background p-1 shadow-[0_8px_24px_rgb(0_0_0/0.08)]"
        >
          {days.map((day) => (
            <li key={day.date} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={day.date === date}
                onClick={() => go(day)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[15px] transition hover:bg-gray-100 ${
                  day.date === date ? "text-foreground" : "text-gray-600"
                }`}
              >
                {day.label}
                {day.date === date && <span aria-hidden="true">✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
