"use client";

import { useEffect, useSyncExternalStore } from "react";
import { todayISO } from "@slopkins/core/dates";
import { createClient } from "@/lib/supabase/client";
import type { ActivityBadgeData, ActivityCountSource, ActivityWatermarks } from "@slopkins/core/activity/types";

type Source = "social" | "favorites";
const sources = ["social", "favorites"] as const;
let viewer: string | null = null;
let date: string | null = null;
let count = 0;
let request: AbortController | null = null;
let lastFetch = 0;
let cache: Partial<Record<Source, ActivityCountSource>> = {};
let seen: Record<Source, string | null> = { social: null, favorites: null };
const listeners = new Set<() => void>();

function publish() {
  const next = (cache.social?.count ?? 0) + (cache.favorites?.count ?? 0);
  if (next === count) return;
  count = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function scope(id: string | null) {
  if (viewer === id) return;
  request?.abort();
  request = null;
  viewer = id;
  date = null;
  cache = {};
  seen = { social: null, favorites: null };
  lastFetch = 0;
  publish();
}

function checkDate() {
  const current = todayISO();
  if (date === current) return;
  date = current;
  delete cache.favorites;
  lastFetch = 0;
  publish();
}

async function refresh(force = false) {
  checkDate();
  if (!viewer || (!force && (request || Date.now() - lastFetch < 60_000))) return;
  request?.abort();
  const controller = new AbortController();
  const account = viewer;
  request = controller;
  lastFetch = Date.now();
  try {
    const response = await fetch("/activity/count/v2", { cache: "no-store", signal: controller.signal });
    if (!response.ok) return;
    const result = await response.json() as ActivityBadgeData | { viewer: null };
    if (controller.signal.aborted || viewer !== account) return;
    if (!result.viewer) { scope(null); return; }
    if (result.viewer !== viewer) return;
    checkDate();
    if (result.serviceDate !== date) return;
    for (const source of sources) {
      const next = result[source];
      if (seen[source] && (!next.seen || next.seen < seen[source])) continue;
      if (next.seen && (!seen[source] || next.seen > seen[source])) reconcile(source, next.seen);
      if (next.count !== null) cache[source] = next;
    }
    publish();
  } catch {
    // Keep eligible observations when refreshing fails.
  } finally {
    if (request === controller) request = null;
  }
}

function reconcile(source: Source, cutoff: string) {
  if (seen[source] && seen[source] >= cutoff) return;
  seen[source] = cutoff;
  const known = cache[source];
  if (!known || (known.seen && known.seen >= cutoff)) return;
  if (known.asOf <= cutoff) cache[source] = { ...known, status: "ok", count: 0, seen: cutoff };
  else delete cache[source];
}

export function activityAcknowledged(update: ActivityWatermarks) {
  if (update.viewer !== viewer) return;
  checkDate();
  for (const source of sources) {
    const cutoff = update[source];
    if (cutoff) reconcile(source, cutoff);
  }
  publish();
  void refresh(true);
}

export function useNewActivityCount() {
  const value = useSyncExternalStore(subscribe, () => count, () => 0);
  useEffect(() => {
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      scope(session?.user.id ?? null);
      void refresh();
    });
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(onVisible, 15_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      data.subscription.unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return value;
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
