import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";
import { PagedActivity } from "@/features/auth-social/activity/paged-activity";
import { getActivityVisit, makeActivityReceipt } from "@/features/auth-social/activity/pages";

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

  const { eligible, ...visit } = await getActivityVisit(supabase, user.id);
  return <PagedActivity key={user.id} visit={{ ...visit, receipt: makeActivityReceipt(eligible) }} />;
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
