"use client";

import { useEffect, useRef, useState } from "react";
import { getHall } from "@/lib/halls";
import { addDays, formatDay } from "@/lib/dates";
import { formatScore } from "../score";
import type { RankedPlate } from "../types";
import { SENTIMENT_STYLES } from "./styles";

/** How many months the map shows, this one included. */
const MONTHS = 6;
/** Largest a square gets on wide screens, in px (smaller on phones). */
const MAX_CELL = 14;
/** Space between squares and between month blocks, in px. */
const GAP = 3;
const MONTH_GAP = 8;

// Squares get darker the more plates were ranked that day (0, 1, 2, 3+).
// Dark mode uses Spirit Blue, since navy disappears on black.
const LEVELS = [
  "bg-gray-100",
  "bg-spirit-blue/35 dark:bg-spirit-blue/25",
  "bg-spirit-blue dark:bg-spirit-blue/60",
  "bg-heritage-blue dark:bg-spirit-blue",
];

type MonthBlock = {
  label: string;
  /** Weekday of the 1st (0 = Sunday): how far down the first column it starts. */
  offset: number;
  /** Every day shown, YYYY-MM-DD (the current month stops at today). */
  days: string[];
  weeks: number;
};

/** The last MONTHS months up to today, each laid out as its own block of weeks. */
function monthBlocks(today: string): MonthBlock[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: MONTHS }, (_, i) => {
    const first = new Date(Date.UTC(year, month - (MONTHS - 1 - i), 1));
    const iso = first.toISOString().slice(0, 10);
    const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const days = Array.from({ length }, (_, d) => addDays(iso, d)).filter((day) => day <= today);
    const offset = first.getUTCDay();
    return {
      label: formatDay(iso, { month: "short", weekday: undefined, day: undefined }),
      offset,
      days,
      weeks: Math.ceil((offset + days.length) / 7),
    };
  });
}

/**
 * A GitHub-style map of the last six months: one square per day, darker the
 * more plates were ranked, one block per month. Tap a day to see its plates.
 * Sits at the top of the profile's Activity tab and hides itself when there's
 * nothing in that time.
 */
export function Eatmap({ plates, today }: { plates: RankedPlate[]; today: string }) {
  const months = monthBlocks(today);
  const start = months[0].days[0];

  // Plates in range, grouped by the day they were eaten.
  const byDay = new Map<string, RankedPlate[]>();
  for (const plate of plates) {
    if (plate.eaten_on < start || plate.eaten_on > today) continue;
    byDay.set(plate.eaten_on, [...(byDay.get(plate.eaten_on) ?? []), plate]);
  }

  const [open, setOpen] = useState<string | null>(null);
  // Roving focus: the map is one tab stop; arrow keys move between days.
  const [focused, setFocused] = useState(today);
  const cells = useRef(new Map<string, HTMLButtonElement>());
  // The squares and the open day. A click anywhere else (including the empty
  // space beside the map on wide screens) closes the day.
  const grid = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Clicking or tapping anywhere outside the map closes the open day.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (grid.current?.contains(target) || panel.current?.contains(target)) return;
      setOpen(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  if (byDay.size === 0) return null;

  // Days with at least one plate, and the longest run of them in a row.
  const activeDays = byDay.size;
  let longest = 0;
  let run = 0;
  for (const block of months) {
    for (const day of block.days) {
      run = byDay.has(day) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
  }

  function move(step: number) {
    const next = addDays(focused, step);
    if (next < start || next > today) return;
    setFocused(next);
    if (open) setOpen(next);
    cells.current.get(next)?.focus();
  }

  const totalWeeks = months.reduce((n, block) => n + block.weeks, 0);
  const maxWidth = totalWeeks * (MAX_CELL + GAP) + (MONTHS - 1) * MONTH_GAP;
  const openPlates = open ? (byDay.get(open) ?? []) : [];

  return (
    <section aria-label="Dining activity" className="mb-6">
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-500">
        <span>
          Active days <span className="font-semibold tabular-nums text-gray-900">{activeDays}</span>
        </span>
        <span>
          Longest streak{" "}
          <span className="font-semibold tabular-nums text-gray-900">
            {longest} {longest === 1 ? "day" : "days"}
          </span>
        </span>
      </p>

      <div
        ref={grid}
        role="group"
        aria-label="Plates ranked per day, last six months. Use the arrow keys to move between days."
        className="mt-3 flex"
        style={{ gap: MONTH_GAP, maxWidth }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(null);
          const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
          if (step === undefined) return;
          event.preventDefault();
          move(step);
        }}
      >
        {months.map((block) => (
          // Each month's width follows how many weeks it spans.
          <div key={block.label} className="min-w-0" style={{ flex: `${block.weeks} 1 0` }}>
            <div
              className="grid"
              style={{
                gap: GAP,
                gridTemplateColumns: `repeat(${block.weeks}, minmax(0, 1fr))`,
                gridTemplateRows: "repeat(7, auto)",
              }}
            >
              {block.days.map((day, i) => {
                const count = byDay.get(day)?.length ?? 0;
                const label = `${formatDay(day, { weekday: "long" })}, ${
                  count === 0 ? "no plates" : count === 1 ? "1 plate" : `${count} plates`
                }`;
                return (
                  <button
                    key={day}
                    ref={(el) => {
                      if (el) cells.current.set(day, el);
                      else cells.current.delete(day);
                    }}
                    type="button"
                    tabIndex={day === focused ? 0 : -1}
                    aria-label={label}
                    aria-pressed={open === day}
                    title={label}
                    onClick={() => {
                      setFocused(day);
                      setOpen(open === day ? null : day);
                    }}
                    // Sunday-first columns, like GitHub: the 1st sits on its weekday's row.
                    style={{
                      gridColumn: Math.floor((block.offset + i) / 7) + 1,
                      gridRow: ((block.offset + i) % 7) + 1,
                    }}
                    className={`aspect-square w-full cursor-pointer rounded-[3px] transition-transform hover:scale-110 motion-reduce:transition-none ${
                      LEVELS[Math.min(count, 3)]
                    } ${day === today ? "ring-[1.5px] ring-brand ring-offset-1 ring-offset-background" : ""} ${
                      open === day ? "scale-110 ring-[1.5px] ring-gray-900 ring-offset-1 ring-offset-background" : ""
                    }`}
                  />
                );
              })}
            </div>
            <p className="mt-1.5 text-center text-[11px] text-gray-400">{block.label}</p>
          </div>
        ))}
      </div>

      {/* The day you tapped: its plates, until you tap it again or close it. */}
      <div aria-live="polite">
        {open && (
          <div ref={panel} className="mt-3 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-white/5">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <p>
                {formatDay(open)}{" "}
                <span className="font-normal text-gray-500">
                  · {openPlates.length === 0 ? "no plates" : openPlates.length === 1 ? "1 plate" : `${openPlates.length} plates`}
                </span>
              </p>
              <button
                type="button"
                onClick={() => {
                  cells.current.get(open)?.focus();
                  setOpen(null);
                }}
                aria-label="Close day"
                className="rounded-full px-1.5 text-lg leading-none text-gray-400 transition hover:text-gray-700"
              >
                ×
              </button>
            </div>
            {openPlates.length === 0 ? (
              <p className="mt-1 text-sm text-gray-500">Nothing ranked this day.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {openPlates.map((plate) => (
                  <li key={plate.meal_id} className="flex min-w-0 items-center gap-2.5 text-sm">
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] border-gray-200 bg-white text-[11px] font-semibold tabular-nums ${
                        SENTIMENT_STYLES[plate.sentiment].number
                      }`}
                    >
                      {formatScore(plate.score)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{plate.dish_names.join(", ") || "A plate"}</span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {[plate.hall_slug && getHall(plate.hall_slug)?.name, plate.meal].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
