"use client";

import { useState, useTransition } from "react";
import { button } from "@/lib/ui";
import { sendFeedbackAction } from "./actions";
import { MAX_FEEDBACK } from "./shared";
import { Dialog } from "@/lib/dialog";

/**
 * "Send feedback" from the More menu: one box, Send, then thanks. Opens as a
 * modal when it mounts; render it only while it's open.
 */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();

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
    <Dialog title={sent ? "Thanks!" : "Send feedback"} onClose={close}>
      {sent ? (
        <div className="space-y-4 px-5 py-4 text-sm">
          <p className="text-gray-700">The Slopkins team reads every note.</p>
          <button type="button" onClick={close} className={button("secondary", { size: "sm", full: true })}>
            Done
          </button>
        </div>
      ) : (
        <form
          className="space-y-4 overflow-y-auto px-5 py-4 text-sm"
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
    </Dialog>
  );
}
