"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { button } from "@/lib/ui";
import { sendFeedbackAction } from "./actions";
import { MAX_FEEDBACK } from "./shared";

/**
 * "Send feedback" from the More menu: one box, Send, then thanks. Opens as a
 * modal when it mounts; render it only while it's open.
 */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();

  // Open as a modal on mount; close on unmount (Next keeps hidden pages alive).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function close() {
    if (!working) onClose();
  }

  function send() {
    setError(null);
    startWorking(async () => {
      const result = await sendFeedbackAction(body, window.location.pathname);
      if (result.error) setError(result.error);
      else setSent(true);
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="feedback-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === dialogRef.current && close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-heritage-blue backdrop:bg-black/40 dark:text-white"
    >
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-5 py-4">
        <h2 id="feedback-title" className="text-lg font-bold">
          {sent ? "Thanks!" : "Send feedback"}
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
          <p className="text-gray-700">The Slopkins team reads every note.</p>
          <button type="button" onClick={close} className={button("secondary", { size: "sm", full: true })}>
            Done
          </button>
        </div>
      ) : (
        <form
          className="space-y-4 px-5 py-4 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && body.trim() && !working) send();
            }}
            maxLength={MAX_FEEDBACK}
            rows={5}
            autoFocus
            aria-label="Your feedback"
            placeholder="Suggestions, complaints, bugs: anything"
            className="block w-full resize-none rounded-xl border border-gray-200 bg-transparent px-3 py-2"
          />
          {error && (
            <p role="alert" className="text-red-600">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={working} className={`flex-1 ${button("secondary", { size: "sm" })}`}>
              Cancel
            </button>
            <button type="submit" disabled={!body.trim() || working} className={`flex-1 ${button("primary", { size: "sm" })}`}>
              {working ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
