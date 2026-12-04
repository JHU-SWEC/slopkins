import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Post } from "@/features/feed/post";
import { getPost } from "@/features/feed/queries";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Post · Slopkins" };

// /post/<meal id> — one post on its own, with all its comments. Notifications
// about a post (likes, comments, bookmarks) open it; ?comment=<id> (from a
// comment, reply or mention notification) scrolls to that comment.
export default function PostPage({ params, searchParams }: PageProps<"/post/[id]">) {
  return (
    <div className="text-heritage-blue dark:text-white">
      <h1 className={`mb-6 ${PAGE_TITLE}`}>Post</h1>
      <Suspense fallback={<PostSkeleton />}>
        {Promise.all([params, searchParams]).then(([{ id }, { comment }]) => (
          <SinglePost id={id} comment={typeof comment === "string" ? comment : undefined} />
        ))}
      </Suspense>
    </div>
  );
}

async function SinglePost({ id, comment }: { id: string; comment?: string }) {
  // Wait for the real request: the sign-in check reads cookies, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const mealId = /^\d{1,15}$/.test(id) ? Number(id) : null;
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    result,
  ] = await Promise.all([getSignedInUser(supabase), mealId ? getPost(supabase, mealId) : null]);

  if (!result?.post) {
    return (
      <EmptyState action={{ label: "Go to feed", href: "/feed" }}>
        This post isn&apos;t here anymore. It may have been deleted.
      </EmptyState>
    );
  }

  return (
    <ul>
      <Post
        post={result.post}
        now={result.now}
        mine={result.post.person.id === user?.id}
        viewer={result.viewer}
        signedIn={!!user}
        showAllComments
        focusCommentId={comment && /^\d{1,15}$/.test(comment) ? Number(comment) : null}
      />
    </ul>
  );
}

function PostSkeleton() {
  return (
    <div
      aria-label="Loading post"
      className="animate-pulse rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_16px_rgb(0_0_0/0.06)] dark:ring-1 dark:ring-white/10"
    >
      <div className="flex items-center gap-3">
        <div className="size-10 rounded-full bg-gray-100 dark:bg-white/10" />
        <div className="h-4 w-40 rounded bg-gray-100 dark:bg-white/10" />
      </div>
      <div className="mt-3 size-[200px] rounded-xl bg-gray-100 dark:bg-white/10" />
    </div>
  );
}
