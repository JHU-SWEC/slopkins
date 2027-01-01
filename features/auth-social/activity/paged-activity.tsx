"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ActivityItem } from "@slopkins/core/activity/types";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import { EmptyState } from "@/lib/ui";
import { ActivityList } from "./activity-list";
import { MarkActivitySeen } from "./mark-seen";
import type { ActivityVisit } from "./pages";

/** What signed-out visitors see instead. */
export function SignedOutActivity() {
  return (
    <EmptyState action={{ label: "Log in", href: "/login?next=/activity" }}>
      Log in to see who followed you and who liked, commented on or bookmarked your posts.
    </EmptyState>
  );
}

export function ActivitySkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading notifications">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="size-11 rounded-full bg-gray-100 dark:bg-white/10" />
          <div className="h-4 flex-1 rounded bg-gray-100 dark:bg-white/10" />
        </div>
      ))}
    </div>
  );
}

export type ActivityDisplay = Omit<ActivityVisit, "eligible"> & { receipt: string | null };
const itemKey = (item: ActivityItem) => item.key;
const blank = { items: [], nextCursor: null };

export function PagedActivity({ visit, preview = false }: { visit: ActivityDisplay; preview?: boolean }) {
  const router = useRouter();
  const [start, setStart] = useState(visit);
  const [generation, setGeneration] = useState(0);
  const [reloadFrom, setReloadFrom] = useState<ActivityDisplay | null>(null);
  if (reloadFrom && reloadFrom !== visit) {
    setStart(visit);
    setGeneration(generation + 1);
    setReloadFrom(null);
  }
  return <ActivityTraversal key={generation} visit={start} preview={preview}
    reload={() => { setReloadFrom(visit); router.refresh(); }} />;
}

function ActivityTraversal({ visit, preview, reload }: { visit: ActivityDisplay; preview: boolean; reload: () => void }) {
  const list = usePagedList<ActivityItem>({ initial: visit.social ?? blank, url: "/activity/more", itemKey });
  const hasFavorites = visit.favorites.items.length > 0;
  return (
    <>
      <MarkActivitySeen receipt={visit.receipt} />
      {(hasFavorites || visit.favorites.status !== "complete") && (
        <section className="mb-6">
          <h2 className="mb-2 text-base font-semibold">Favorites on today&apos;s menu</h2>
          {hasFavorites && <ActivityList items={visit.favorites.items} now={visit.now} lastSeen={visit.state.favorites} />}
          {visit.favorites.status !== "complete" && (
            <p className="text-sm text-gray-500">Some menus couldn&apos;t be checked. Try again later.</p>
          )}
        </section>
      )}
      {!visit.social ? (
        <p role="alert" className="text-sm">Couldn&apos;t load social notifications.{" "}
          {preview ? <Link href="/activity" className="underline">Open notifications</Link>
            : <button type="button" className="underline" onClick={reload}>Retry</button>}
        </p>
      ) : list.items.length ? (
        <ActivityList items={list.items} now={visit.now} lastSeen={visit.state.social} />
      ) : !hasFavorites && visit.favorites.status === "complete" ? (
        <EmptyState action={{ label: "Find people to follow", href: "/explore" }}>No notifications yet.</EmptyState>
      ) : null}
      {preview
        ? <Link href="/activity" className="mt-4 inline-block text-sm font-semibold underline">View all</Link>
        : <PageControls list={list} reload={reload} />}
    </>
  );
}
