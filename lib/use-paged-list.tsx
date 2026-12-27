"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Page } from "@slopkins/core/pagination";

const observeCapability = () => () => {};
const canObserveViewport = () => typeof IntersectionObserver !== "undefined";
const serverCanObserve = () => true;

export function usePagedList<T>({
  initial, url, itemKey, automatic = false, prepend = false,
}: {
  initial: Page<T>;
  url: string;
  itemKey: (item: T) => string | number;
  automatic?: boolean;
  prepend?: boolean;
}) {
  const [page, setPage] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"retry" | "reload" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const canObserve = useSyncExternalStore(observeCapability, canObserveViewport, serverCanObserve);
  const sentinelNode = useRef<HTMLDivElement | null>(null);
  const sentinel = useCallback((node: HTMLDivElement | null) => { sentinelNode.current = node; }, []);
  const active = useRef<AbortController | null>(null);
  const completed = useRef<string | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  const load = useCallback(async () => {
    if (!page.nextCursor || page.nextCursor === completed.current || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError(null);
    setAnnouncement("");
    try {
      const params = new URL(url, window.location.origin);
      params.searchParams.set("cursor", page.nextCursor);
      const response = await fetch(params, { cache: "no-store", signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError([400, 401, 404, 409, 410].includes(response.status) ? "reload" : "retry");
        return;
      }
      const next = await response.json() as Page<T>;
      if (controller.signal.aborted) return;
      completed.current = page.nextCursor;
      const keys = new Set(page.items.map(itemKey));
      const additions = next.items.filter((item) => {
        const key = itemKey(item);
        if (keys.has(key)) return false;
        keys.add(key);
        return true;
      });
      setPage((current) => ({
        items: prepend ? [...additions, ...current.items] : [...current.items, ...additions],
        nextCursor: next.nextCursor,
      }));
      if (additions.length) setAnnouncement(`${additions.length} more ${additions.length === 1 ? "item" : "items"} loaded.`);
    } catch {
      if (!controller.signal.aborted) setError("retry");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }, [itemKey, page, prepend, url]);

  const reset = (next: Page<T>) => {
    active.current?.abort();
    active.current = null;
    completed.current = null;
    setPending(false);
    setError(null);
    setAnnouncement("");
    setPage(next);
  };

  useEffect(() => {
    if (!automatic || !canObserve || pending || error || !page.nextCursor || !sentinelNode.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void load();
    }, { rootMargin: "300px 0px" });
    observer.observe(sentinelNode.current);
    return () => observer.disconnect();
  }, [automatic, canObserve, error, load, page.nextCursor, pending]);

  return {
    items: page.items, nextCursor: page.nextCursor, load, pending, error, announcement, sentinel, reset,
    manual: !automatic || !canObserve,
  };
}

export function PageControls<T>({ list: { sentinel, pending, error, announcement, manual, nextCursor, load, items }, reload }: {
  list: ReturnType<typeof usePagedList<T>>;
  reload: () => void;
}) {
  const control = error === "reload" ? "Reload list" : error ? "Retry" : "Load more";
  return (
    <div className="mt-4 text-center text-sm text-gray-500">
      <div ref={sentinel} aria-hidden="true" />
      <p role="status" className={pending ? "" : "sr-only"}>{pending ? "Loading…" : announcement}</p>
      {error && <p role="alert">{error === "reload" ? "This list has changed." : "Couldn't load more items."}</p>}
      {(error || (manual && nextCursor)) && (
        <button type="button" className="min-h-10 px-3 font-semibold underline" aria-disabled={pending}
          onClick={() => error === "reload" ? reload() : void load()}>
          {control}
        </button>
      )}
      {!nextCursor && items.length > 0 && <p>You&apos;re all caught up.</p>}
    </div>
  );
}
