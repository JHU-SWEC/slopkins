import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeCursor, encodeCursor, isBigintId, isTimestamp } from "@/lib/page-cursor";
import { PaginationError, type Page } from "@/lib/pagination";
import type { FeedPost, PostList } from "./queries";

// Hydrate only the selected post IDs through the reply-aware query. The
// older pagination RPC's thread payload predates replies and mentions.
async function getPagePosts(supabase: SupabaseClient, ids: number[]): Promise<FeedPost[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.rpc("get_posts", {
    p_author_ids: null, p_meal_ids: ids, p_limit: ids.length,
  });
  if (error) throw error;
  const hydrated = data as Pick<PostList, "posts">;
  const byId = new Map(hydrated.posts.map((post) => [post.id, post]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export type PostPage = Page<FeedPost> & Pick<PostList, "now" | "viewer"> & {
  membership: string;
};

export async function getPostPage(
  supabase: SupabaseClient,
  viewerId: string | null,
  target: string | null,
  cursor?: string,
): Promise<PostPage> {
  const scope = target ? `posts:${target}:${viewerId ?? "anon"}` : `feed:${viewerId}`;
  const [at, id, membership] = cursor === undefined
    ? []
    : decodeCursor(cursor, scope, [isTimestamp, isBigintId, (value) => /^[0-9a-f]{32}$/.test(value)]);
  const args = { p_before_at: at, p_before_id: id };
  const { data, error } = await (target
    ? supabase.rpc("get_profile_posts_page", { ...args, p_profile: target })
    : supabase.rpc("get_feed_page", args));
  if (error) throw error;
  const result = data as {
    viewer: PostList["viewer"];
    posts: Pick<FeedPost, "id">[];
    after: { at: string; id: string } | null;
    hasMore: boolean;
    scope: string;
  };
  if (membership && membership !== result.scope) throw new PaginationError(409, "Your feed has changed.");
  return {
    items: await getPagePosts(supabase, result.posts.map((post) => post.id)),
    viewer: result.viewer,
    now: Date.now(),
    membership: result.scope,
    nextCursor: result.hasMore && result.after
      ? encodeCursor(scope, [result.after.at, result.after.id, result.scope])
      : null,
  };
}
