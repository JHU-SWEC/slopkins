import { PagedPosts } from "@/features/feed/paged-posts";
import type { PostPage } from "@slopkins/core/feed/pages";
import { EmptyState } from "@/lib/ui";

/**
 * The Posts tab: every meal this person logged, newest first, as the same
 * cards the feed uses. One card per meal, not per dish.
 */
export function ProfilePosts({
  list,
  isOwner,
  viewerId,
  username,
}: {
  list: PostPage;
  isOwner: boolean;
  viewerId: string | null;
  username: string;
}) {
  if (list.items.length === 0) {
    return isOwner ? (
      <EmptyState action={{ label: "Log a meal", href: "/dining" }}>Meals you log will show up here.</EmptyState>
    ) : (
      <EmptyState>No meals logged yet.</EmptyState>
    );
  }

  return (
    // The profile header is blue text; posts use the feed's colors.
    <PagedPosts key={`${username}:${viewerId}`} initial={list} endpoint={`/u/${encodeURIComponent(username)}/posts/more`}
      viewerId={viewerId} signedIn={viewerId !== null} className="space-y-4 text-gray-900" />
  );
}
