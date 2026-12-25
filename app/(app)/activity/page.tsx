import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { PAGE_TITLE } from "@/lib/ui";
import { ActivitySkeleton, PagedActivity, SignedOutActivity } from "@/features/auth-social/activity/paged-activity";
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

  if (!user) return <SignedOutActivity />;

  const { eligible, ...visit } = await getActivityVisit(supabase, user.id);
  return <PagedActivity key={user.id} visit={{ ...visit, receipt: makeActivityReceipt(eligible) }} />;
}
