import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Post } from "@/features/feed/post";
import { getFeed } from "@/features/feed/queries";
import { Logo } from "../logo";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Feed · Slopkins" };

// /feed — meals logged by you and the people you follow, with their scores.
export default function FeedPage() {
  return (
    <>
      {/* Phones: the home screen opens with the logo, like Instagram. Laptops
          have the logo at the top of the sidebar, so the page is titled
          "Your feed" instead (and the small label above the posts is hidden). */}
      <h1>
        <Logo className="h-14 md:hidden" />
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

  const { posts, now, viewer } = await getFeed(supabase);
  if (posts.length === 0) {
    return (
      <EmptyState className="mt-6" action={{ label: "Find people to follow", href: "/explore" }}>
        Your feed is empty. Follow friends to see what they&apos;re eating, or tap Log to post your own
        meal.
      </EmptyState>
    );
  }

  // The label sits just above the newest post, apart from the title.
  return (
    <section className="mt-6" aria-labelledby="feed-label">
      <h2 id="feed-label" className="text-sm text-gray-500 md:hidden">
        Your feed
      </h2>
      <ul className="mt-2 space-y-4 md:mt-0">
        {posts.map((post) => (
          <Post key={post.id} post={post} now={now} mine={post.person.id === user.id} viewer={viewer} />
        ))}
      </ul>
    </section>
  );
}

function FeedSkeleton() {
  return (
    // Same label and spacing as the loaded feed, so nothing jumps.
    <div className="mt-6" aria-label="Loading feed">
      <p className="text-sm text-gray-500 md:hidden">Your feed</p>
      <div className="mt-2 animate-pulse space-y-4 md:mt-0">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_16px_rgb(0_0_0/0.06)] dark:ring-1 dark:ring-white/10">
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
