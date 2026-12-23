/** Deleting needs a sign-in this recent, so a borrowed phone or a stolen token isn't enough. */
export const RECENT_SIGN_IN_MS = 10 * 60_000;

/**
 * Whether a token's sign-in is recent. Reads `amr`, which keeps the time of the
 * sign-in; `iat` won't do, because every hourly refresh resets it.
 * Only pass claims from a token that has been checked.
 */
export function signedInRecently(claims: { amr?: unknown } | null | undefined, now = Date.now()) {
  const entries = Array.isArray(claims?.amr) ? claims.amr : [];
  const times = entries.flatMap((entry: unknown) => {
    const { method, timestamp } = (entry ?? {}) as { method?: unknown; timestamp?: unknown };
    return method !== "token_refresh" && typeof timestamp === "number" ? [timestamp * 1000] : [];
  });
  const latest = Math.max(...times);
  // A minute of slack for clocks that disagree.
  return latest <= now + 60_000 && now - latest <= RECENT_SIGN_IN_MS;
}
