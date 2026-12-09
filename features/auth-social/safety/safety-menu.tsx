"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { button } from "@/lib/ui";
import { blockUserAction, unblockUserAction } from "./actions";
import { ReportDialog } from "./report-dialog";
import { publishUserBlocked, type ReportTarget } from "./shared";

const NOUN = { post: "post", comment: "comment", profile: "profile" } as const;

/**
 * "⋯" on someone else's post or profile: Report, and Block (with a confirm
 * step) or Unblock. Signed-in viewers only.
 */
export function SafetyMenu({
  target,
  person,
  blocked = false,
  onReported,
  align = "left",
  buttonClassName = "grid size-11 place-items-center rounded-full text-xl leading-none text-gray-400 transition hover:bg-gray-100 hover:text-gray-600",
}: {
  target: ReportTarget;
  person: { id: string; username: string };
  /** You've blocked them (profiles show Unblock instead). */
  blocked?: boolean;
  onReported?: () => void;
  align?: "left" | "right";
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();
  const root = useRef<HTMLDivElement>(null);

  // Close on a tap outside or Escape.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setConfirming(false);
    setError(null);
  }

  function block() {
    setError(null);
    startWorking(async () => {
      const result = await blockUserAction(person.id);
      if (result.error) return setError(result.error);
      publishUserBlocked(person.id);
      close();
    });
  }

  function unblock() {
    setError(null);
    startWorking(async () => {
      const result = await unblockUserAction(person.id);
      if (result.error) return setError(result.error);
      close();
    });
  }

  const item = "block w-full px-4 py-3 text-left text-sm font-medium transition hover:bg-gray-50 disabled:opacity-40";

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More options for this ${NOUN[target.kind]}`}
        className={buttonClassName}
      >
        ⋯
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute top-11 z-20 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {confirming ? (
            <div className="p-4 text-left">
              <p className="text-sm font-semibold text-gray-900">Block @{person.username}?</p>
              <p className="mt-1 text-xs text-gray-500">
                You&apos;ll unfollow each other and stop seeing each other&apos;s posts and comments. They can&apos;t
                follow you, comment on your posts, or see your profile. They won&apos;t be told.
              </p>
              {error && (
                <p role="alert" className="mt-2 text-xs text-red-600">
                  {error}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={working}
                  className={`flex-1 ${button("secondary", { size: "sm" })}`}
                >
                  Cancel
                </button>
                <button type="button" onClick={block} disabled={working} className={`flex-1 ${button("danger", { size: "sm" })}`}>
                  {working ? "Blocking…" : "Block"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  setReporting(true);
                }}
                className={`${item} text-red-600`}
              >
                Report {NOUN[target.kind]}
              </button>
              {blocked ? (
                <button type="button" role="menuitem" onClick={unblock} disabled={working} className={`${item} text-gray-700`}>
                  {working ? "Unblocking…" : `Unblock @${person.username}`}
                </button>
              ) : (
                <button type="button" role="menuitem" onClick={() => setConfirming(true)} className={`${item} text-gray-700`}>
                  Block @{person.username}
                </button>
              )}
              {error && (
                <p role="alert" className="px-4 pb-3 text-xs text-red-600">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {reporting && (
        <ReportDialog
          target={target}
          person={person}
          alreadyBlocked={blocked}
          onReported={onReported}
          onClose={() => setReporting(false)}
        />
      )}
    </div>
  );
}
