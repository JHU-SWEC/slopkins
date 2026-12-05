"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import { placeName } from "@/lib/halls";
import { addDays, formatDay, todayISO } from "@/lib/dates";
import { MONTHS, monthBlocks } from "../eatmap-data";
import type { EatmapData, EatmapPlate, RankingPage } from "../pages";
import { SerifScore } from "./serif-score";

/** Largest a square gets on wide screens, in px (smaller on phones). */
const MAX_CELL = 14;
/** Space between squares and between month blocks, in px. */
const GAP = 3;
const MONTH_GAP = 8;

// Squares get deeper the more plates were ranked that day (0, 1, 2, 3+), in
// JHU blue (Spirit Blue in dark mode). Not green: that's the "liked" verdict.
const LEVELS = ["bg-gray-100", "bg-jhu-blue/30", "bg-jhu-blue/65", "bg-jhu-blue"];

/**
 * A GitHub-style map of the last six months: one square per day, darker the
 * more plates were ranked, one block per month. Tap a day to see its plates.
 * Sits at the top of the profile's Activity tab and hides itself when there's
 * nothing in that time.
 */
export function Eatmap({ data, endpoint }: { data: EatmapData; endpoint: string }) {
  const router = useRouter();
  const { today, firstDay: start } = data;
  const months = monthBlocks(today);
  const [updatedCounts, setUpdatedCounts] = useState<Record<string, number>>({});
  const counts = { ...data.days, ...updatedCounts };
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

  useEffect(() => {
    const check = () => {
      if (todayISO() !== today) router.refresh();
    };
    const timer = window.setInterval(check, 15_000);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router, today]);

  const activeDays = Object.values(counts).filter((count) => count > 0).length;
  if (activeDays === 0) return null;

  let longest = 0;
  let run = 0;
  for (const block of months) {
    for (const day of block.days) {
      run = (counts[day] ?? 0) > 0 ? run + 1 : 0;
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
  const maxWidth = totalWeeks * (MAX_CELL + GAP) - MONTHS * GAP + (MONTHS - 1) * MONTH_GAP;

  return (
    <section aria-label="Dining activity" className="mb-6">
      {/* Numbers first. A one-day run isn't a streak, so it shows from two. */}
      <p className="text-sm text-gray-500">
        <span className="font-semibold tabular-nums text-gray-900">{activeDays}</span>{" "}
        {activeDays === 1 ? "active day" : "active days"}
        {longest >= 2 && (
          <>
            {" · "}
            <span className="font-semibold tabular-nums text-gray-900">{longest}</span>-day best streak
          </>
        )}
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
          // Each month's width follows how many weeks it spans. The basis holds
          // its own gaps between weeks, so the free space split by weeks gives
          // every month the same square size (a one-week month isn't bigger).
          <div
            key={block.label}
            className="min-w-0"
            style={{ flex: `${block.weeks} 1 ${(block.weeks - 1) * GAP}px` }}
          >
            <div
              className="grid"
              style={{
                gap: GAP,
                gridTemplateColumns: `repeat(${block.weeks}, minmax(0, 1fr))`,
                gridTemplateRows: "repeat(7, auto)",
              }}
            >
              {/* A square-sized spacer on every weekday row, so a row with no
                  days yet (the current month's first week, e.g. Sun–Mon when
                  the 1st was a Tuesday) keeps its height and stays in line
                  with the other months. */}
              {Array.from({ length: 7 }, (_, row) => (
                <div
                  key={`row-${row}`}
                  aria-hidden
                  className="aspect-square w-full"
                  style={{ gridColumn: 1, gridRow: row + 1 }}
                />
              ))}
              {block.days.map((day, i) => {
                const count = counts[day] ?? 0;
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
                  · {(counts[open] ?? 0) === 0 ? "no plates" : counts[open] === 1 ? "1 plate" : `${counts[open]} plates`}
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
            <EatmapDay key={open} url={`${endpoint}?day=${open}&window=${today}`}
              onWindowChange={() => { setOpen(null); router.refresh(); }}
              onCount={(total) => setUpdatedCounts((days) => ({ ...days, [open]: total }))} />
          </div>
        )}
      </div>
    </section>
  );
}

const plateKey = (plate: EatmapPlate) => plate.meal_id;

function EatmapDay({ url, onCount, onWindowChange }: {
  url: string; onCount: (total: number) => void; onWindowChange: () => void;
}) {
  const [generation, setGeneration] = useState(0);
  const [result, setResult] = useState<{ data?: RankingPage<EatmapPlate>; error?: true } | null>(null);
  const callbacks = useRef({ onCount, onWindowChange });
  useEffect(() => { callbacks.current = { onCount, onWindowChange }; }, [onCount, onWindowChange]);

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 409) {
          callbacks.current.onWindowChange();
          return;
        }
        if (!response.ok) throw new Error("Day request failed");
        const data = await response.json() as RankingPage<EatmapPlate>;
        if (controller.signal.aborted) return;
        setResult({ data });
        callbacks.current.onCount(data.total);
      } catch {
        if (!controller.signal.aborted) setResult({ error: true });
      }
    }
    void read();
    return () => controller.abort();
  }, [generation, url]);

  const reload = () => { setResult(null); setGeneration((value) => value + 1); };
  if (result?.error) return <button type="button" onClick={reload} className="mt-2 text-sm underline">Retry loading plates</button>;
  if (!result?.data) return <p role="status" className="mt-2 text-sm text-gray-500">Loading plates…</p>;
  return <EatmapDayRows key={generation} initial={result.data} url={url} reload={reload} />;
}

function EatmapDayRows({ initial, url, reload }: {
  initial: RankingPage<EatmapPlate>; url: string; reload: () => void;
}) {
  const list = usePagedList({ initial, url, itemKey: plateKey });
  if (!list.items.length) return <p className="mt-1 text-sm text-gray-500">Nothing ranked this day.</p>;
  return (
    <>
      <ul className="mt-2 space-y-2">
        {list.items.map((plate) => (
          <li key={plate.meal_id} className="flex min-w-0 items-center gap-2.5 text-sm">
            <SerifScore score={plate.score} sentiment={plate.sentiment} className="min-w-7 text-[0.95rem]" />
            <span className="min-w-0 flex-1 text-pretty break-words">{plate.dish_names.join(", ") || "A plate"}</span>
            <span className="shrink-0 text-xs text-gray-500">
              {[plate.hall_slug && placeName(plate.hall_slug, plate.tabs), plate.meal].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      <PageControls list={list} reload={reload} />
    </>
  );
}
