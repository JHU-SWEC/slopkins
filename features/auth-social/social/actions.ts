"use server";

import { refresh } from "next/cache";
import * as writes from "@slopkins/core/social/writes";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export type FollowResult = writes.SocialResult;

/** Follow (follow = true) or unfollow (follow = false) another user. */
export async function setFollowing(targetId: string, follow: boolean): Promise<FollowResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to follow people." };
  const result = await writes.setFollowing({ supabase, userId: user.id }, targetId, follow);
  // Re-render the page so follower counts and lists show the change.
  if (!result.error) refresh();
  return result;
}
