"use client";

import { useEffect, useSyncExternalStore } from "react";

// The number on the bell: notifications since you last opened Activity.
// One shared count for both bells (phones' top-right link, laptops' sidebar
// button), fetched from /activity/count when the app loads, when you come
// back to the tab, and every minute while it's open.
let count = 0;
const listeners = new Set<() => void>();
let inFlight = false;
let lastFetch = 0;

const REFRESH_MS = 60_000;

function set(value: number) {
  if (value === count) return;
  count = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function refresh() {
  // Two bells mount at once; one request is enough.
  if (inFlight || Date.now() - lastFetch < 5_000) return;
  inFlight = true;
  lastFetch = Date.now();
  try {
    const res = await fetch("/activity/count", { cache: "no-store" });
    if (res.ok) set(((await res.json()) as { count: number }).count);
  } catch {
    // Offline or a blip: keep the last count.
  } finally {
    inFlight = false;
  }
}

/** Call when Activity is opened (page or panel): the server marks it seen too. */
export function clearNewActivity() {
  lastFetch = Date.now();
  set(0);
}

/**
 * The current count. Pass `seen` while Activity is on screen, so the badge
 * stays clear even if a refresh lands before the server records the visit.
 */
export function useNewActivityCount(seen = false): number {
  const value = useSyncExternalStore(subscribe, () => count, () => 0);

  useEffect(() => {
    if (seen) {
      clearNewActivity();
      return;
    }
    void refresh();
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), REFRESH_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [seen]);

  return seen ? 0 : value;
}

/** Small red count in the bell's top-right corner; nothing when it's 0. */
export function NewActivityBadge({ count, className = "" }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white dark:ring-(--background) ${className}`}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

/** "Notifications" plus the count, for screen readers. */
export function notificationsLabel(count: number) {
  return count > 0 ? `Notifications, ${count} new` : "Notifications";
}
