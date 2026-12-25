"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";
import { ActivitySkeleton, PagedActivity, SignedOutActivity, type ActivityDisplay } from "./paged-activity";

type Loaded =
  | { signedIn: false }
  | { signedIn: true; visit: ActivityDisplay };

/**
 * Laptops: notifications slide out from the left edge in place of the
 * sidebar, over the page you're on, like Instagram on the web. Phones don't use this; their bell opens the
 * full /activity page. Loads fresh each time it opens.
 */
export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let viewer: string | null | undefined;
    let pending: AbortController | undefined;
    const { data: auth } = createClient().auth.onAuthStateChange((_, session) => {
      const id = session?.user.id ?? null;
      if (viewer === id) return;
      viewer = id;
      pending?.abort();
      setFailed(false);
      if (!id) {
        setData({ signedIn: false });
        return;
      }
      setData(null);
      const controller = new AbortController();
      pending = controller;
      fetch("/activity/panel/v2", { cache: "no-store", signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<Loaded>) : Promise.reject()))
        .then((loaded) => { if (!controller.signal.aborted) setData(loaded); })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    });
    return () => {
      auth.subscription.unsubscribe();
      pending?.abort();
    };
  }, []);

  // Esc closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      {/* Clicking anywhere outside the panel closes it. */}
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 hidden md:block" />
      <aside
        aria-label="Notifications"
        // Following a link closes the panel (even one to the page you're on).
        onClick={(event) => (event.target as HTMLElement).closest("a") && onClose()}
        className="fixed inset-y-0 left-0 z-30 hidden w-[400px] flex-col rounded-r-2xl border-r border-gray-200 bg-white text-heritage-blue shadow-xl md:flex dark:text-white"
      >
        <div className="flex items-center justify-between px-6 pb-2 pt-7">
          <h2 className={PAGE_TITLE}>Notifications</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="-mr-2 rounded-full px-2 text-2xl leading-none text-gray-400 hover:text-gray-700"
          >
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-6 pt-2">
          {failed ? (
            <EmptyState>Couldn&apos;t load notifications. Try again in a bit.</EmptyState>
          ) : !data ? (
            <ActivitySkeleton />
          ) : !data.signedIn ? (
            <SignedOutActivity />
          ) : (
            <PagedActivity visit={data.visit} preview />
          )}
        </div>
      </aside>
    </>
  );
}
