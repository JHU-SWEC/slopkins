"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import type { PostPage } from "@slopkins/core/feed/pages";
import { Post } from "./post";
import { POST_MUTATION_EVENT, type PostMutation } from "./post-mutation";
import { BLOCKED_EVENT } from "@/features/auth-social/safety/shared";
import type { FeedPost } from "@slopkins/core/feed/queries";
import { scrollBehavior } from "@/lib/scroll";
import { TopPill } from "@/lib/top-pill";

const postKey = (post: FeedPost) => post.id;

export function PagedPosts({ initial, endpoint, signedIn, viewerId, automatic = false, className }: {
  initial: PostPage;
  endpoint: string;
  signedIn: boolean;
  viewerId: string | null;
  automatic?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [generation, setGeneration] = useState(0);
  const [observed, setObserved] = useState(initial);
  const [start, setStart] = useState(initial);
  const [reloadFrom, setReloadFrom] = useState<PostPage | null>(null);
  if (observed !== initial) {
    setObserved(initial);
    if ((reloadFrom && reloadFrom !== initial) || start.membership !== initial.membership) {
      setStart(initial);
      setGeneration(generation + 1);
      setReloadFrom(null);
    }
  }
  return <PostTraversal key={generation} initial={start} latest={initial} endpoint={endpoint}
    signedIn={signedIn} viewerId={viewerId} automatic={automatic} className={className}
    reload={() => { setReloadFrom(initial); router.refresh(); }} />;
}

function PostTraversal({ initial, latest, endpoint, signedIn, viewerId, automatic, className, reload }: {
  initial: PostPage;
  latest: PostPage;
  endpoint: string;
  signedIn: boolean;
  viewerId: string | null;
  automatic: boolean;
  className?: string;
  reload: () => void;
}) {
  const list = usePagedList({ initial, url: endpoint, itemKey: postKey, automatic });
  const [mutations, setMutations] = useState<Record<number, PostMutation>>({});
  // People you block while this list is open: their posts go at once.
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const onBlocked = (event: Event) => setBlocked((current) => new Set(current).add((event as CustomEvent<string>).detail));
    window.addEventListener(BLOCKED_EVENT, onBlocked);
    return () => window.removeEventListener(BLOCKED_EVENT, onBlocked);
  }, []);
  useEffect(() => {
    const onChange = (event: Event) => {
      const change = (event as CustomEvent<PostMutation>).detail;
      setMutations((current) => ({
        ...current,
        [change.id]: { ...current[change.id], ...change, patch: { ...current[change.id]?.patch, ...change.patch } },
      }));
    };
    window.addEventListener(POST_MUTATION_EVENT, onChange);
    return () => window.removeEventListener(POST_MUTATION_EVENT, onChange);
  }, []);
  const refreshed = new Map(latest.items.map((post) => [post.id, post]));
  const loaded = new Set(list.items.map(postKey));
  // Your own post, just written above the list, goes straight to the top.
  // Anyone else's waits behind the pill.
  const newest = initial.items[0]?.at;
  const mineNew = latest.items.filter((post) => !loaded.has(post.id) && post.person.id === viewerId
    && (!newest || Date.parse(post.at) > Date.parse(newest)));
  const hasNew = latest.items.some((post) => !loaded.has(post.id) && !mineNew.includes(post));
  return (
    <>
      {/* Newer posts aren't pushed in on their own, which would shift what you're
          reading: this goes back to the top and loads them. */}
      <TopPill shown={hasNew} onClick={() => {
        window.scrollTo({ top: 0, behavior: scrollBehavior() });
        reload();
      }}>
        New posts
      </TopPill>
      <ul className={className}>
        {[...mineNew, ...list.items].map((item) => {
          if (mutations[item.id]?.deleted || blocked.has(item.person.id)) return null;
          const post = { ...(refreshed.get(item.id) ?? item), ...mutations[item.id]?.patch };
          return <Post key={post.id} post={post} now={latest.now} mine={post.person.id === viewerId}
            viewer={latest.viewer} signedIn={signedIn} />;
        })}
      </ul>
      <PageControls list={list} reload={reload} />
    </>
  );
}
