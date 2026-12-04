"use client";

import type { ActionResult } from "./actions";

export const POST_MUTATION_EVENT = "slopkins:post-mutation";
export type PostMutation = ActionResult & { id: number };

export function publishPostMutation(id: number, result: ActionResult) {
  if (result.patch || result.deleted) {
    window.dispatchEvent(new CustomEvent<PostMutation>(POST_MUTATION_EVENT, { detail: { id, ...result } }));
  }
}
