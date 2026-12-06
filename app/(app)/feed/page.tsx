import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PagedPosts } from "@/features/feed/paged-posts";
import { getPostPage } from "@/features/feed/pages";
import { Logo } from "../logo";
import { BadgeProgress } from "@/features/badges/badge-progress";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Feed · Slopkins" };

// /feed — meals logged by you and the people you follow, with their scores.
export default function FeedPage() {
  return (
    <>
      {/* Keep the mobile logo aligned with the fixed bell and settings buttons. */}
      <h1 className="sticky top-0 z-30 -mx-4 -mt-8 bg-background py-2.5 md:static md:mx-0 md:mt-0 md:bg-transparent md:py-0">
        <Logo className="mx-auto h-10 md:hidden" />
        <span className={`hidden md:block ${PAGE_TITLE}`}>
          Your feed
        </span>
      </h1>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed />
      </Suspense>
    </>
  );
}

async function Feed() {
  // Wait for the real request: the sign-in check reads cookies, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);

  if (!user) {
    return (
      <EmptyState className="mt-6" action={{ label: "Log in", href: "/login" }}>
        Log in to see what your friends are eating.
      </EmptyState>
    );
  }

  const page = await getPostPage(supabase, user.id, null);
  // Loads on its own so the posts never wait on it.
  const badges = (
    <Suspense fallback={null}>
      <BadgeProgress userId={user.id} />
    </Suspense>
  );
  if (page.items.length === 0) {
    return (
      <>
        {badges}
        <EmptyState className="mt-6" action={{ label: "Find people to follow", href: "/explore" }}>
          Your feed is empty. Follow friends to see what they&apos;re eating, or tap Log to post your own
          meal.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      {badges}
      <section className="mt-4 md:mt-6" aria-label="Posts">
        <PagedPosts key={user.id} initial={page} endpoint="/feed/more" signedIn viewerId={user.id} automatic />
      </section>
    </>
  );
}

function FeedSkeleton() {
  return (
    // Same spacing as the loaded feed, so nothing jumps.
    <div className="mt-4 md:mt-6" aria-label="Loading feed">
      <div className="animate-pulse">
        {[0, 1, 2].map((i) => (
          <div key={i} className="border-b border-gray-200 py-6">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-gray-100" />
              <div className="h-4 flex-1 rounded bg-gray-100" />
            </div>
            <div className="mt-3 h-6 w-2/3 rounded-full bg-gray-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
