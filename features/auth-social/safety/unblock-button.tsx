"use client";

import { useState, useTransition } from "react";
import { button } from "@/lib/ui";
import { unblockUserAction } from "./actions";

/** Takes the Follow button's place on the profile of someone you blocked. */
export function UnblockButton({ targetId }: { targetId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();

  function unblock() {
    setError(null);
    startWorking(async () => {
      const result = await unblockUserAction(targetId);
      if (result.error) setError(result.error);
    });
  }

  return (
    <>
      <button type="button" onClick={unblock} disabled={working} className={`w-full ${button("secondary", { size: "sm" })}`}>
        {working ? "Unblocking…" : "Unblock"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </>
  );
}
