"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { publishPostMutation } from "@/features/feed/post-mutation";
import { button } from "@/lib/ui";
import { blockUserAction, reportAction } from "./actions";
import {
  MAX_REPORT_DETAILS,
  REPORT_REASONS,
  type ReportReason,
  type ReportTarget,
} from "@slopkins/core/safety/reasons";
import { publishUserBlocked } from "./shared";

const NOUN = { post: "post", comment: "comment", profile: "profile" } as const;

/**
 * "Report this post / comment / profile": pick a reason, add details if you
 * like, send. Afterward it offers to block the person too. Opens as a modal
 * when it mounts; render it only while reporting.
 */
export function ReportDialog({
  target,
  person,
  alreadyBlocked = false,
  onReported,
  onClose,
}: {
  target: ReportTarget;
  /** Whose post, comment or profile it is. */
  person: { id: string; username: string };
  alreadyBlocked?: boolean;
  /** Hide it on screen right away (the server hides it from you from now on). */
  onReported?: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);
  const [blocked, setBlocked] = useState(alreadyBlocked);
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();
  const noun = NOUN[target.kind];
  const titleId = `report-${target.kind}-${target.id}`;

  // Open as a modal on mount; close on unmount (Next keeps hidden pages alive).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function close() {
    if (working) return;
    // Hide what was reported only once the dialog closes, so the "Thanks"
    // screen isn't yanked away with the post it sits on.
    if (sent) {
      if (target.kind === "post") publishPostMutation(target.id, { deleted: true });
      onReported?.();
    }
    onClose();
  }

  function send() {
    if (!reason) return;
    setError(null);
    startWorking(async () => {
      const result = await reportAction(target, reason, details);
      if (result.error) setError(result.error);
      else setSent(true);
    });
  }

  function block() {
    setError(null);
    startWorking(async () => {
      const result = await blockUserAction(person.id);
      if (result.error) return setError(result.error);
      setBlocked(true);
      publishUserBlocked(person.id);
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === dialogRef.current && close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-heritage-blue backdrop:bg-black/40 dark:text-white"
    >
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-5 py-4">
          <h2 id={titleId} className="text-lg font-bold">
            {sent ? "Thanks for telling us" : `Report ${noun}`}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mr-1 rounded-full px-2 text-2xl leading-none text-gray-400 hover:text-gray-700"
          >
            ×
          </button>
        </div>

        {sent ? (
          <div className="space-y-4 px-5 py-4 text-sm">
            <p className="text-gray-700">
              The Slopkins team will look at it. You won&apos;t see this {noun} anymore. @{person.username} won&apos;t
              know you reported it.
            </p>
            {!blocked && target.kind !== "profile" && (
              <p className="text-gray-700">You can also block @{person.username} so you don&apos;t see each other at all.</p>
            )}
            {blocked && <p className="text-gray-700">You blocked @{person.username}.</p>}
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              {!blocked && (
                <button type="button" onClick={block} disabled={working} className={`flex-1 ${button("danger", { size: "sm" })}`}>
                  {working ? "Blocking…" : `Block @${person.username}`}
                </button>
              )}
              <button type="button" onClick={close} disabled={working} className={`flex-1 ${button("secondary", { size: "sm" })}`}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
            <fieldset>
              <legend className="font-semibold">Why are you reporting this {noun}?</legend>
              <div className="mt-2 space-y-1">
                {REPORT_REASONS.map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-gray-50"
                  >
                    <input
                      type="radio"
                      name={`${titleId}-reason`}
                      value={option.value}
                      checked={reason === option.value}
                      onChange={() => setReason(option.value)}
                      className="size-4 accent-current"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="font-semibold">Anything else we should know?</span>
              <span className="text-gray-500"> (optional)</span>
              <textarea
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={MAX_REPORT_DETAILS}
                rows={3}
                className="mt-1.5 block w-full resize-none rounded-xl border border-gray-200 bg-transparent px-3 py-2"
              />
            </label>
            <p className="text-xs text-gray-500">
              Reports go to the Slopkins team. @{person.username} won&apos;t know who reported them.
            </p>
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={close} disabled={working} className={`flex-1 ${button("secondary", { size: "sm" })}`}>
                Cancel
              </button>
              <button
                type="button"
                onClick={send}
                disabled={!reason || working}
                className={`flex-1 ${button("danger", { size: "sm" })}`}
              >
                {working ? "Sending…" : "Send report"}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
