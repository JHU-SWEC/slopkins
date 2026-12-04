"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import type { PostPage } from "./pages";
import { Post } from "./post";
import { POST_MUTATION_EVENT, type PostMutation } from "./post-mutation";
import type { FeedPost } from "./queries";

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
  const hasNew = latest.items.some((post) => !loaded.has(post.id));
  return (
    <>
      {hasNew && <button type="button" onClick={reload} className="mb-3 text-sm font-semibold underline">Reload posts</button>}
      <ul className={className}>
        {list.items.map((item) => {
          if (mutations[item.id]?.deleted) return null;
          const post = { ...(refreshed.get(item.id) ?? item), ...mutations[item.id]?.patch };
          return <Post key={post.id} post={post} now={latest.now} mine={post.person.id === viewerId}
            viewer={latest.viewer} signedIn={signedIn} />;
        })}
      </ul>
      <PageControls list={list} reload={reload} />
    </>
  );
}
