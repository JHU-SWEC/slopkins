// The feed, one post, its comments, and what you can do to them.
import { getCommentsPage, getPostDetail, getPostPage, type PostPage } from "@slopkins/core/feed/pages";
import type { FeedComment, FeedPost } from "@slopkins/core/feed/queries";
import * as writes from "@slopkins/core/feed/writes";
import { PaginationError, type Page } from "@slopkins/core/pagination";
import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient,
} from "@tanstack/react-query";
import { tell } from "./alerts";
import { ApiError, messageOf } from "./api";
import { tick } from "./haptics";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

type PostDetail = Awaited<ReturnType<typeof getPostDetail>>;
type Comments = Page<FeedComment> & { total: number };
type Pages<P> = InfiniteData<P, string | undefined>;

const commentsKey = (viewer: string | null, meal: number, parent?: number) => ["comments", viewer, meal, parent ?? null];

/** Your feed, or one person's posts, newest first, a page at a time. */
export function usePosts(target: string | "feed", enabled = true) {
  const viewer = useViewerId();
  return useInfiniteQuery({
    queryKey: ["posts", viewer, target],
    queryFn: ({ pageParam }) => getPostPage(supabase, viewer, target === "feed" ? null : target, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: enabled && (target !== "feed" || viewer !== null),
    // Pages already read are only fetched again by a pull or after five minutes.
    staleTime: 5 * 60_000,
  });
}

/** Loads the next page, or starts over if who you follow has changed since the first. */
export function loadMore(list: ReturnType<typeof usePosts>) {
  if (list.isFetching) return;
  void (list.error instanceof PaginationError ? list.refetch() : list.fetchNextPage());
}

export function usePost(id: string, focus?: string) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["post", viewer, id, focus ?? null],
    queryFn: () => getPostDetail(supabase, id, viewer, focus),
  });
}

/** A post's comments, newest page first. The last few come with the post and show until the page arrives. */
export function useComments(post: FeedPost) {
  const viewer = useViewerId();
  return useInfiniteQuery({
    queryKey: commentsKey(viewer, post.id),
    queryFn: ({ pageParam }): Promise<Comments> => getCommentsPage(supabase, String(post.id), viewer!, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: {
      pages: [{ items: post.comments, total: post.commentCount ?? post.comments.length, nextCursor: null }],
      pageParams: [undefined],
    },
  });
}

export function useReplies(meal: number, parent: number, enabled: boolean) {
  const viewer = useViewerId();
  return useInfiniteQuery({
    queryKey: commentsKey(viewer, meal, parent),
    queryFn: ({ pageParam }): Promise<Comments> => getCommentsPage(supabase, String(meal), viewer!, pageParam, String(parent)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** Changes posts everywhere they're on screen. Return null to take one away. */
export function patchPosts(queries: QueryClient, change: (post: FeedPost) => FeedPost | null) {
  queries.setQueriesData<Pages<PostPage>>({ queryKey: ["posts"] }, (data) => data && {
    ...data,
    pages: data.pages.map((page) => ({ ...page, items: page.items.flatMap((post) => change(post) ?? []) })),
  });
  queries.setQueriesData<PostDetail>({ queryKey: ["post"] }, (data) => data?.post ? { ...data, post: change(data.post) } : data);
}

export const patchPost = (queries: QueryClient, id: number, change: (post: FeedPost) => FeedPost | null) =>
  patchPosts(queries, (post) => (post.id === id ? change(post) : post));

function patchComments(queries: QueryClient, meal: number, change: (comments: FeedComment[]) => FeedComment[]) {
  queries.setQueriesData<Pages<Comments>>({ predicate: ({ queryKey }) => queryKey[0] === "comments" && queryKey[2] === meal },
    (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: change(page.items) })) });
}

/** Turns a shared write's `{ error }` into a throw, so a mutation can undo itself. */
async function orThrow<Result extends { error?: string }>(write: Promise<Result>): Promise<Result> {
  const result = await write;
  if (result.error) throw new ApiError("failed", result.error);
  return result;
}

function useCaller() {
  const viewer = useViewerId();
  // Only used by controls that signed-out people don't see.
  return { supabase, userId: viewer! };
}

const TOGGLES = {
  like: { write: writes.setPostLiked, on: "likedByMe", count: "likes" },
  save: { write: writes.setPlateSaved, on: "savedByMe", count: "saves" },
} as const;

/** Like or save a post. Flips at once, then takes the server's count. */
export function useTogglePost(kind: keyof typeof TOGGLES, id: number) {
  const queries = useQueryClient();
  const caller = useCaller();
  const { write, on: flag, count } = TOGGLES[kind];
  const mutationKey = ["toggle-post", kind, id];
  const flip = (on: boolean) => patchPost(queries, id, (post) =>
    post[flag] === on ? post : { ...post, [flag]: on, [count]: Math.max(0, post[count] + (on ? 1 : -1)) });
  return useMutation({
    mutationKey,
    // Quick taps are sent one after another, so the last one wins.
    scope: { id: mutationKey.join() },
    mutationFn: (on: boolean) => orThrow(write(caller, id, on)),
    onMutate: (on) => {
      tick();
      flip(on);
    },
    onSettled: (result, error, on) => {
      if (queries.isMutating({ mutationKey }) > 1) return; // a later tap will settle it
      if (error) {
        flip(!on);
        tell(messageOf(error));
      } else if (result?.patch) {
        patchPost(queries, id, (post) => ({ ...post, ...result.patch }));
      }
      if (kind === "save") void queries.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

export function useEditPost(id: number) {
  const queries = useQueryClient();
  const caller = useCaller();
  return useMutation({
    mutationFn: async (changes: writes.PostChanges) => {
      const result = await writes.editPost(caller, id, changes);
      // An edit can fail halfway with part of it saved: show that part.
      if (result.patch) patchPost(queries, id, (post) => ({ ...post, ...result.patch }));
      return orThrow(Promise.resolve(result));
    },
  });
}

export function useDeletePost(id: number) {
  const queries = useQueryClient();
  const caller = useCaller();
  return useMutation({
    mutationFn: () => orThrow(writes.deletePost(caller, id)),
    onSuccess: () => {
      patchPost(queries, id, () => null);
      void queries.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) => tell(messageOf(error)),
  });
}

/** Posts a comment, or a reply to `parentId`. Resolves once it's in the list. */
export function useAddComment(meal: number) {
  const queries = useQueryClient();
  const caller = useCaller();
  return useMutation({
    mutationFn: ({ body, parentId }: { body: string; parentId: number | null }) =>
      orThrow(writes.addComment(caller, meal, body, parentId)),
    onSuccess: async ({ comment }, { parentId }) => {
      patchPost(queries, meal, (post) => ({
        ...post,
        commentCount: (post.commentCount ?? post.comments.length) + 1,
        comments: comment && parentId === null ? [...post.comments, comment] : post.comments,
      }));
      if (comment && parentId === null) {
        const viewer = caller.userId;
        queries.setQueryData<Pages<Comments>>(commentsKey(viewer, meal), (data) => data && {
          ...data,
          pages: data.pages.map((page, index) => (index === 0 ? { ...page, items: [...page.items, comment] } : page)),
        });
      }
      if (parentId !== null) {
        patchComments(queries, meal, (items) =>
          items.map((item) => (item.id === parentId ? { ...item, replyCount: (item.replyCount ?? 0) + 1 } : item)));
        await queries.invalidateQueries({ queryKey: commentsKey(caller.userId, meal, parentId) });
      }
    },
  });
}

/** Takes a comment off the screen, after a delete or a report. Its replies go with it. */
export function useForgetComment(meal: number) {
  const queries = useQueryClient();
  return (comment: FeedComment) => {
    const gone = (item: FeedComment) => item.id === comment.id || item.parentId === comment.id;
    patchComments(queries, meal, (items) => items.filter((item) => !gone(item))
      .map((item) => (item.id === comment.parentId ? { ...item, replyCount: Math.max(0, (item.replyCount ?? 0) - 1) } : item)));
    patchPost(queries, meal, (post) => ({
      ...post,
      comments: post.comments.filter((item) => !gone(item)),
      commentCount: Math.max(0, (post.commentCount ?? post.comments.length) - 1 - (comment.replyCount ?? 0)),
    }));
  };
}

export function useDeleteComment(meal: number) {
  const caller = useCaller();
  const forget = useForgetComment(meal);
  return useMutation({
    mutationFn: (comment: FeedComment) => orThrow(writes.deleteComment(caller, comment.id)),
    onSuccess: (_result, comment) => forget(comment),
    onError: (error) => tell(messageOf(error)),
  });
}

export function useLikeComment(meal: number, id: number) {
  const queries = useQueryClient();
  const caller = useCaller();
  const mutationKey = ["like-comment", id];
  const flip = (on: boolean) => {
    const change = (items: FeedComment[]) => items.map((item) =>
      item.id === id && item.likedByMe !== on ? { ...item, likedByMe: on, likes: Math.max(0, item.likes + (on ? 1 : -1)) } : item);
    patchComments(queries, meal, change);
    patchPost(queries, meal, (post) => ({ ...post, comments: change(post.comments) }));
  };
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: (on: boolean) => orThrow(writes.setCommentLiked(caller, id, on)),
    onMutate: (on) => {
      tick();
      flip(on);
    },
    onError: (error, on) => {
      if (queries.isMutating({ mutationKey }) > 1) return;
      flip(!on);
      tell(messageOf(error));
    },
  });
}
