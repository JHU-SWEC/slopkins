"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { addDays, formatDay, weekStart } from "@/lib/dates";

export type MenuDay = {
  date: string; // YYYY-MM-DD
  href: string;
  /** "Today", "Yesterday", "Tomorrow", or e.g. "Saturday, Dec 6". */
  label: string;
  isToday: boolean;
};

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * The day you're looking at, as one quiet word in the menu's status line
 * ("Today ▾"). Tapping it opens a small calendar of the days you can browse
 * (Sunday-to-Saturday rows, like Nutrislice's weeks). Picking a day navigates
 * in a transition, so the control says it's loading until the new menu
 * arrives; `onLeave` lets the menu dim meanwhile.
 */
export function DayMenu({ days, date, onLeave }: { days: MenuDay[]; date: string; onLeave?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<MenuDay | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const today = days.find((day) => day.isToday) ?? days[0];
  const current = days.find((day) => day.date === date) ?? today;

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

  // Whole weeks from the Sunday before the first day to the Saturday after the
  // last (menuDays is already whole weeks); any day outside it shows faint.
  const byDate = new Map(days.map((day) => [day.date, day]));
  const first = weekStart(days[0].date);
  const last = addDays(weekStart(days[days.length - 1].date), 6);
  const cells: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);

  return (
    // Phones: not relative, so the calendar opens from the left edge of the row
    // around it (it would run off the screen from the day's word). Wider: under the word.
    <div ref={box} className="md:relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        // -my-3 py-3: a 44px-tall tap target that takes no more room than the text.
        className={`-my-3 flex items-center gap-1 py-3 text-sm transition hover:text-foreground ${
          pending ? "animate-pulse text-foreground" : current.isToday ? "text-gray-500" : "text-foreground"
        }`}
      >
        {pending && picked ? `Loading ${picked.label}…` : current.label}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Pick a day"
          className="absolute left-0 top-full z-40 mt-2 w-[17rem] rounded-xl border border-gray-200 bg-background p-3 shadow-[0_8px_24px_rgb(0_0_0/0.08)]"
        >
          <div className="flex items-baseline justify-between px-1">
            <p className="font-serif text-[15px]">{monthSpan(days[0].date, days[days.length - 1].date)}</p>
            {!current.isToday && (
              <button type="button" onClick={() => go(today)} className="text-[13px] text-gray-500 hover:text-foreground">
                Today
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-7 text-center text-[11px] text-gray-400" aria-hidden="true">
            {WEEKDAYS.map((w, i) => (
              <span key={i}>{w}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-y-0.5">
            {cells.map((d) => {
              const day = byDate.get(d);
              const num = Number(d.slice(8));
              if (!day) {
                return (
                  <span key={d} className="grid h-9 place-items-center text-[14px] text-gray-300" aria-hidden="true">
                    {num}
                  </span>
                );
              }
              const selected = d === date;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => go(day)}
                  aria-pressed={selected}
                  aria-label={day.isToday ? `Today, ${formatDay(d, { weekday: "long" })}` : formatDay(d, { weekday: "long" })}
                  className={`mx-auto grid size-9 place-items-center rounded-full text-[14px] tabular-nums transition ${
                    selected
                      ? "bg-foreground text-background"
                      : day.isToday
                        ? "font-semibold text-foreground ring-1 ring-gray-300 hover:bg-gray-100"
                        : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {num}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** "December" or "Nov – Dec" for the months the browsable days cover. */
function monthSpan(from: string, to: string) {
  const month = (d: string, style: "long" | "short") => formatDay(d, { weekday: undefined, day: undefined, month: style });
  return from.slice(0, 7) === to.slice(0, 7) ? month(from, "long") : `${month(from, "short")} – ${month(to, "short")}`;
}
