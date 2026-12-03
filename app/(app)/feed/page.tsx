import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Post } from "@/features/feed/post";
import { getFeed } from "@/features/feed/queries";
import { Logo } from "../logo";
import ServingNow from "@/features/dining/serving-now";
import { halls } from "@/lib/halls";
import Link from "next/link";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Feed · Slopkins" };

// /feed — meals logged by you and the people you follow, with their scores.
export default function FeedPage() {
  return (
    <div data-rail className="xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-12">
      <div className="min-w-0">
        {/* Phones: the home screen opens with the logo and then the posts, like
            Instagram. The logo shares a row with the floating bell, ? and
            settings buttons (top-3, 36px tall, centered 30px down): 40px tall
            and pulled up from main's 32px top padding to start at 10px, so its
            center lines up with theirs. Laptops have the logo at the top of the
            sidebar, so the page is titled "Your feed" instead. */}
        <h1 className="-mt-[22px] md:mt-0">
          <Logo className="h-10 md:hidden" />
          <span className={`hidden md:block ${PAGE_TITLE}`}>
            Your feed
          </span>
        </h1>
        <Suspense fallback={<FeedSkeleton />}>
          <Feed />
        </Suspense>
      </div>
      <ServingNowColumn />
    </div>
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

  return (
    <section className="mt-4 md:mt-6" aria-label="Posts">
      <ul>
        {posts.map((post) => (
          <Post key={post.id} post={post} now={now} mine={post.person.id === user.id} viewer={viewer} />
        ))}
      </ul>
    </section>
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

/**
 * Wide screens: what's good at each hall right now, beside the feed. Each
 * hall's line streams in on its own (the menus are cached; one scores query each).
 */
function ServingNowColumn() {
  return (
    <aside aria-label="Serving now" className="sticky top-8 mt-2 hidden self-start xl:block">
      <h2 className="text-[13px] text-gray-500">Serving now</h2>
      <ul className="mt-2">
        {halls.map((hall) => (
          <li key={hall.slug} className="border-b border-gray-200">
            <Link href={`/dining/${hall.slug}`} className="block py-4 transition hover:opacity-70">
              <span className="font-serif text-[1.41rem] leading-none">{hall.name}</span>
              <Suspense>
                <ServingNow hall={hall} />
              </Suspense>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
