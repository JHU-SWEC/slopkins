import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";
import { ActivityList } from "@/features/auth-social/activity/activity-list";
import { MarkActivitySeen } from "@/features/auth-social/activity/mark-seen";
import { getActivity, getActivitySeenAt } from "@/features/auth-social/activity/queries";
import { ACTIVITY_SEEN_COOKIE } from "@/features/auth-social/activity/shared";

export const metadata: Metadata = { title: "Notifications · Slopkins" };

// /activity — things people did to you: follows, and likes, comments and bookmarks on your posts.
export default function ActivityPage() {
  return (
    <div className="text-heritage-blue dark:text-white">
      <h1 className={`mb-6 ${PAGE_TITLE}`}>Notifications</h1>
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity />
      </Suspense>
    </div>
  );
}

async function Activity() {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);

  if (!user) {
    return (
      <EmptyState action={{ label: "Log in", href: "/login" }}>
        Log in to see who followed you and who liked, commented on or bookmarked your posts.
      </EmptyState>
    );
  }

  const cookieStore = await cookies();
  const [{ items, now }, lastSeen] = await Promise.all([
    getActivity(supabase, user.id),
    getActivitySeenAt(supabase, user.id, cookieStore.get(ACTIVITY_SEEN_COOKIE)?.value ?? null),
  ]);

  return (
    <>
      <MarkActivitySeen />
      {items.length === 0 ? (
        <EmptyState action={{ label: "Find people to follow", href: "/explore" }}>
          No notifications yet. When people follow you, like, comment on or bookmark your posts, or a favorite dish is on the menu,
          you&apos;ll see it here.
        </EmptyState>
      ) : (
        <ActivityList items={items} lastSeen={lastSeen} now={now} />
      )}
    </>
  );
}

function ActivitySkeleton() {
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
