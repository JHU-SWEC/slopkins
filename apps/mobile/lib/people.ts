// Following, blocking and reporting people.
import type { ApiReport } from "@slopkins/core/api/types";
import { getBlockedPeople } from "@slopkins/core/safety/blocks";
import { getFollowPage } from "@slopkins/core/social/queries";
import { BLOCK_EXPLAINED, setBlocked, setFollowing } from "@slopkins/core/social/writes";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { confirm, tell } from "./alerts";
import { api, ApiError, messageOf } from "./api";
import { tick } from "./haptics";
import { usePages } from "./pages";
import { patchPosts } from "./posts";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

const hasPeople = ["people", "explore", "profile", "activity"];

/** Turns Follow into Following wherever that person is on screen. */
function patchFollow(queries: QueryClient, id: string, on: boolean) {
  const change = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(change);
    if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
    const item = value as { id?: string; person?: { id: string }; profile?: { id: string } };
    const copy = Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, change(inner)]));
    return "iFollow" in copy && [item.id, item.person?.id, item.profile?.id].includes(id) ? { ...copy, iFollow: on } : copy;
  };
  queries.setQueriesData({ predicate: ({ queryKey }) => hasPeople.includes(String(queryKey[0])) },
    (data: unknown) => (data === undefined ? data : change(data)));
}

/** Follow or unfollow. Flips at once and flips back if it didn't work. */
export function useFollow(id: string) {
  const viewer = useViewerId();
  const queries = useQueryClient();
  const mutationKey = ["follow", id];
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: async (on: boolean) => {
      const { error } = await setFollowing({ supabase, userId: viewer! }, id, on);
      if (error) throw new ApiError("failed", error);
    },
    onMutate: (on) => {
      tick();
      patchFollow(queries, id, on);
    },
    onSettled: (_result, error, on) => {
      if (queries.isMutating({ mutationKey }) > 1) return; // a later tap will settle it
      if (error) {
        patchFollow(queries, id, !on);
        tell(messageOf(error));
      }
      for (const queryKey of [["profile"], ["posts"], ["people"], ["suggest-people"], ["friends-by-hall"]]) void queries.invalidateQueries({ queryKey });
    },
  });
}

export function useFollowList(profile: string, kind: "followers" | "following") {
  const viewer = useViewerId();
  return usePages(["people", viewer, profile, kind], (cursor) => getFollowPage(supabase, profile, kind, viewer, cursor));
}

export function useBlockedPeople() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["people", viewer, "blocked"], queryFn: () => getBlockedPeople(supabase, viewer!), enabled: viewer !== null,
  });
}

/** Blocks someone or takes a block back, then reloads everything it could change. */
export function useBlock() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, block }: { id: string; block: boolean }) => {
      const { error } = await setBlocked({ supabase, userId: viewer! }, id, block);
      if (error) throw new ApiError("failed", error);
    },
    onSuccess: (_result, { id, block }) => {
      if (block) patchPosts(queries, (post) => (post.person.id === id ? null : post));
      void queries.invalidateQueries();
    },
    onError: (error) => tell(messageOf(error)),
  });
}

export const confirmBlock = (username: string) => confirm(`Block @${username}?`, BLOCK_EXPLAINED, "Block");

/** Goes through the website, which emails the team. */
export const sendReport = (report: ApiReport) => api("/reports", { method: "POST", body: report });
