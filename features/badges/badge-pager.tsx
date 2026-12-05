"use client";

import { useState, type ReactNode } from "react";

const PAGE = 10;

/** The expanded badge list, ten at a time with Previous / Next. */
export function BadgePager({ rows }: { rows: ReactNode[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(rows.length / PAGE);
  const start = page * PAGE;
  const button = "rounded-full border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-600 transition hover:border-brand hover:text-brand disabled:pointer-events-none disabled:opacity-40";

  return (
    <>
      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{rows.slice(start, start + PAGE)}</ul>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between">
          <button type="button" className={button} disabled={page === 0} onClick={() => setPage(page - 1)}>
            ‹ Previous
          </button>
          <span className="text-xs tabular-nums text-gray-500" aria-live="polite">
            {start + 1}–{Math.min(start + PAGE, rows.length)} of {rows.length}
          </span>
          <button type="button" className={button} disabled={page === pages - 1} onClick={() => setPage(page + 1)}>
            Next ›
          </button>
        </div>
      )}
    </>
  );
}
