"use client";

import { useOptimistic, useState, useTransition } from "react";
import { LogInLink } from "@/features/auth-social/log-in-link";
import { reportRawMeatAction, undoRawMeatReportAction } from "./actions";
import { WarningIcon } from "./alert-list";

// In a dish's sheet: how many people reported it raw today, and a button to
// report it yourself (or take your report back). Flips the moment you tap it.
export function RawMeatReport({
  hallSlug,
  menuTypeSlug,
  foodId,
  count,
  reported,
  canReport,
  showLogIn = false,
}: {
  hallSlug: string;
  menuTypeSlug: string;
  foodId: number;
  /** Reports on this dish today, everyone's. */
  count: number;
  /** You reported it today. */
  reported: boolean;
  /** Signed in and looking at today's menu. */
  canReport: boolean;
  /** Signed out on today's menu: point them to log in so they can report. */
  showLogIn?: boolean;
}) {
  const [shown, setShown] = useOptimistic({ count, reported });
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function toggle() {
    const next = !shown.reported;
    setError("");
    startTransition(async () => {
      setShown({ reported: next, count: Math.max(0, shown.count + (next ? 1 : -1)) });
      const input = { hallSlug, menuTypeSlug, foodId };
      const result = next ? await reportRawMeatAction(input) : await undoRawMeatReportAction(input);
      if (result.error) setError(result.error);
    });
  }

  if (shown.count === 0 && !canReport && !showLogIn) return null;

  return (
    <div className="mt-5">
      {shown.count > 0 && (
        <p className="flex items-center gap-2 rounded-xl bg-disliked/10 px-3 py-2 text-[14px] font-medium text-disliked">
          <WarningIcon />
          {shown.count === 1
            ? "1 person reported raw meat in this dish today"
            : `${shown.count} people reported raw meat in this dish today`}
        </p>
      )}
      {canReport && (
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          aria-pressed={shown.reported}
          className={`mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full text-[15px] transition disabled:opacity-60 ${
            shown.reported
              ? "border border-gray-300 hover:bg-gray-100"
              : "border border-disliked/40 text-disliked hover:bg-disliked/10"
          }`}
        >
          {shown.reported ? "You reported raw meat · Undo" : "Report raw meat"}
        </button>
      )}
      {!canReport && showLogIn && (
        // Quiet: the sheet's main button is about ranking, and a red one here
        // makes every dish look suspect.
        <LogInLink className="inline-flex min-h-11 items-center text-[13px] text-gray-500 underline decoration-gray-300 underline-offset-4 transition hover:text-foreground">
          Log in to report raw meat
        </LogInLink>
      )}
      {error && (
        <p role="alert" className="mt-2 text-center text-[13px] text-disliked">
          {error}
        </p>
      )}
    </div>
  );
}
