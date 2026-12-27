// The words and the link of a push. No imports from Next or Supabase, so it's easy to test.
import { postName } from "@slopkins/core/feed/text";

/** What claim_notification() returns for a row that should be sent. */
export type PushToSend = {
  kind: "comment" | "reply" | "mention" | "tag" | "follow" | "like" | "save";
  tokens: string[];
  mealId: number | null;
  commentId: number | null;
  /** Who did it. */
  username: string;
  name: string;
  meal: string | null;
  hall: string | null;
  /** The comment. */
  body: string | null;
};

const MAX_BODY = 180;

/** What shows on the phone, and `path`: the screen in the app it opens. */
export function pushMessage(push: PushToSend): { title: string; body: string; data: { path: string } } {
  const post = postName(push);
  const comment = push.body?.replace(/\s+/g, " ").trim() ?? "";
  // By character, not by code unit, so an emoji is never cut in half.
  const letters = [...comment];
  const quote = letters.length > MAX_BODY ? `${letters.slice(0, MAX_BODY - 1).join("")}…` : comment;
  const path = push.kind === "follow" ? `/u/${push.username}`
    : `/post/${push.mealId}${push.commentId ? `?comment=${push.commentId}` : ""}`;
  const title = {
    comment: `${push.name} commented on your ${post}`,
    reply: `${push.name} replied to you`,
    mention: `${push.name} mentioned you`,
    tag: push.name,
    follow: push.name,
    like: push.name,
    save: push.name,
  }[push.kind];
  const body = {
    comment: quote,
    reply: quote,
    mention: quote,
    tag: `Tagged you in their ${post}`,
    follow: "Started following you",
    like: `Liked your ${post}`,
    save: `Bookmarked your ${post}`,
  }[push.kind];
  return { title, body, data: { path } };
}
