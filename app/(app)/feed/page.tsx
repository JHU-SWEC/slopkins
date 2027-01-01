import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { FeedInvites } from "@/features/auth-social/invites/feed-invites";
import { getInviteEmailConfig } from "@/features/auth-social/invites/email-config";
import { getInviteAppUrl, INVITE_PROMPT_COOKIE, winterInvitesLeft } from "@/features/auth-social/invites/shared";
import { PagedPosts } from "@/features/feed/paged-posts";
import { DraftBanner } from "@/features/ranking/components/draft-banner";
import { PostComposer } from "@/features/feed/post-composer";
import { getPostPage } from "@slopkins/core/feed/pages";
import { Logo } from "../logo";
import { BadgeProgress } from "@/features/badges/badge-progress";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Feed · Slopkins" };

// /feed — meals logged by you and the people you follow, with their
// scores, and text posts, written in the box at the top.
export default function FeedPage() {
  return (
    <>
      {/* Keep the mobile logo aligned with the fixed bell and settings buttons. */}
      <h1 className="winter-feed-bar sticky top-0 z-30 -mx-4 -mt-8 bg-background py-2.5 md:static md:mx-0 md:mt-0 md:bg-transparent md:py-0">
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

  return (
    <>
      <DraftBanner className="mb-4" />
      <PostComposer />
      <Suspense>
        <FeedReferral supabase={supabase} userId={user.id} />
      </Suspense>
      <Suspense>
        <BadgeProgress userId={user.id} />
      </Suspense>
      <Suspense fallback={<FeedSkeleton />}>
        <FeedPosts supabase={supabase} userId={user.id} />
      </Suspense>
    </>
  );
}

async function FeedReferral({ supabase, userId }: { supabase: Awaited<ReturnType<typeof createClient>>; userId: string }) {
  const welcome = (await cookies()).get(INVITE_PROMPT_COOKIE)?.value === userId;
  const { data: referral } = await supabase.from("profiles")
    .select("referral_code, referral_count, invite_emails_sent_count, is_developer, profile_skin_seen")
    .eq("id", userId).single();
  if (!referral) return null;

  const invitesLeft = winterInvitesLeft(referral);
  return (
    <FeedInvites key={userId} welcome={welcome} invitesLeft={invitesLeft}
      showUnlock={invitesLeft === 0 && !referral.is_developer && !referral.profile_skin_seen}
      emailAvailable={Boolean(getInviteEmailConfig())}
      referralCode={referral.referral_code} appUrl={getInviteAppUrl()} />
  );
}

async function FeedPosts({ supabase, userId }: { supabase: Awaited<ReturnType<typeof createClient>>; userId: string }) {
  const page = await getPostPage(supabase, userId, null);
  if (page.items.length === 0) {
    return (
      <EmptyState className="mt-6" action={{ label: "Find people to follow", href: "/explore" }}>
        Your feed is empty. Follow friends to see what they&apos;re eating, or tap Log to post your own
        meal.
      </EmptyState>
    );
  }

  return (
    <section className="mt-4 md:mt-6" aria-label="Posts">
      <PagedPosts key={userId} initial={page} endpoint="/feed/more" signedIn viewerId={userId} automatic />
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
