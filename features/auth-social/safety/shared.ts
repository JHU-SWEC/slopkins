export * from "@slopkins/core/safety/reasons";

export const BLOCKED_EVENT = "slopkins:user-blocked";

/** Tells lists already on screen (like the feed) to drop someone's posts right away. */
export function publishUserBlocked(userId: string) {
  window.dispatchEvent(new CustomEvent<string>(BLOCKED_EVENT, { detail: userId }));
}
