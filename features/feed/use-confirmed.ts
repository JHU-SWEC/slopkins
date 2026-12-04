import { useState } from "react";

/**
 * The value the server last confirmed, starting from `prop`. Optimistic UI
 * should build on this rather than the prop: if the prop doesn't update after
 * a write (refresh() is slow or doesn't reach this parent), the optimistic
 * value would snap back to the stale prop and the tap would seem lost.
 * A new prop from the server still wins (same as FollowButton).
 */
export function useConfirmed<T>(prop: T) {
  const [confirmed, setConfirmed] = useState(prop);
  const [prev, setPrev] = useState(prop);
  if (!Object.is(prop, prev) && JSON.stringify(prop) !== JSON.stringify(prev)) {
    setPrev(prop);
    setConfirmed(prop);
  }
  return [confirmed, setConfirmed] as const;
}
