import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeCursor, encodeCursor, isBigintId, isTimestamp } from "@/lib/page-cursor";
import { PaginationError, type Page } from "@/lib/pagination";
import type { FeedComment, FeedPost, PostList } from "./queries";

type CommentPage = Page<FeedComment> & { total: number };
type WireComments = {
  items: FeedComment[];
  total: number;
  commentTotal?: number;
  hasMore: boolean;
  after: { at: string; id: string } | null;
};
type WirePost = Omit<FeedPost, "comments"> & { thread: WireComments };

function commentScope(meal: string, viewer: string | null, parent?: string) {
  return `comments:${viewer}:${meal}:${parent ?? "root"}`;
}

function shapeComments(wire: WireComments, scope: string): CommentPage {
  return {
    items: wire.items,
    total: wire.commentTotal ?? wire.total,
    nextCursor: wire.hasMore && wire.after ? encodeCursor(scope, [wire.after.at, wire.after.id]) : null,
  };
}

function shapePost({ thread, ...post }: WirePost, viewer: string | null): FeedPost {
  const page = shapeComments(thread, commentScope(String(post.id), viewer));
  return { ...post, comments: page.items, commentCount: page.total, olderComments: page.nextCursor };
}

export async function getCommentsPage(
  supabase: SupabaseClient, meal: string, viewer: string, cursor?: string, parent?: string,
): Promise<CommentPage> {
  const scope = commentScope(meal, viewer, parent);
  const [at, id] = cursor === undefined ? [] : decodeCursor(cursor, scope, [isTimestamp, isBigintId]);
  const args = { p_meal: meal, p_before_at: at, p_before_id: id };
  const { data, error } = await (parent
    ? supabase.rpc("get_comment_replies", { ...args, p_parent: parent })
    : supabase.rpc("get_comments_page", args));
  if (error) throw error;
  return shapeComments(data as WireComments, scope);
}

export type CommentFocus = { root: FeedComment; reply: FeedComment | null };

export async function getPostDetail(
  supabase: SupabaseClient, meal: string, viewer: string | null, focus?: string,
) {
  const [result, focusResult] = await Promise.all([
    supabase.rpc("get_post_detail_v2", { p_meal: meal }),
    viewer && focus ? supabase.rpc("get_comment_focus", { p_meal: meal, p_comment: focus }) : null,
  ]);
  if (result.error) throw result.error;
  if (focusResult?.error) throw focusResult.error;
  const data = result.data as { posts: WirePost[]; viewer: PostList["viewer"] };
  return {
    now: Date.now(),
    viewer: data.viewer,
    post: data.posts[0] ? shapePost(data.posts[0], viewer) : null,
    focus: (focusResult?.data ?? null) as CommentFocus | null,
  };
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
    posts: WirePost[];
    after: { at: string; id: string } | null;
    hasMore: boolean;
    scope: string;
  };
  if (membership && membership !== result.scope) throw new PaginationError(409, "Your feed has changed.");
  return {
    items: result.posts.map((post) => shapePost(post, viewerId)),
    viewer: result.viewer,
    now: Date.now(),
    membership: result.scope,
    nextCursor: result.hasMore && result.after
      ? encodeCursor(scope, [result.after.at, result.after.id, result.scope])
      : null,
  };
}
