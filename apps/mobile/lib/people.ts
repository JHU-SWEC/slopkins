// Blocking and reporting people and what they post.
import type { ApiReport } from "@slopkins/core/api/types";
import { BLOCK_EXPLAINED, setBlocked } from "@slopkins/core/social/writes";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { confirm, tell } from "./alerts";
import { api, ApiError, messageOf } from "./api";
import { patchPosts } from "./posts";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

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
