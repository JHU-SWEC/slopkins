"use client";

import { useEffect } from "react";
import { markActivitySeen } from "./actions";
import { activityAcknowledged } from "./new-count";

// Once the Activity page is on screen, remember that you've seen it.
// (This page keeps its "New" highlights until you come back next time.)
export function MarkActivitySeen({ receipt }: { receipt: string | null }) {
  useEffect(() => {
    if (receipt) void markActivitySeen(receipt).then((result) => {
      if (result) activityAcknowledged(result);
    });
  }, [receipt]);
  return null;
}
