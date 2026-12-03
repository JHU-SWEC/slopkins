// Same building blocks as the dining and feed pages.
import type { Sentiment } from "../types";

export const SENTIMENT_LABELS: Record<Sentiment, { heading: string; prompt: string }> = {
  liked: { heading: "Liked", prompt: "Loved it" },
  fine: { heading: "Fine", prompt: "It was fine" },
  disliked: { heading: "Didn't like", prompt: "Not for me" },
};

/**
 * Score colors. `score`: a filled badge (menus, ranked lists). `number`: just
 * the number's color, for the gray-ringed circle on feed posts.
 */
export const SENTIMENT_STYLES: Record<Sentiment, { score: string; number: string }> = {
  liked: { score: "bg-liked text-background", number: "text-liked" },
  fine: { score: "bg-fine text-background", number: "text-fine" },
  disliked: { score: "bg-disliked text-background", number: "text-disliked" },
};

/** A list of rows on the page, split by hairlines (no box), like the menu. */
export const listBox = "divide-y divide-gray-200 border-y border-gray-200";
