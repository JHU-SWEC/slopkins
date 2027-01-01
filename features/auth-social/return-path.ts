// Where signing in takes you back to. /login?next=<path> carries it to the
// sign-in button, which keeps it in a cookie while you're at Google or Apple;
// /auth/callback reads it.
export const RETURN_COOKIE = "slopkins_return";
export const RETURN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 10 * 60,
} as const;

const MAX_LENGTH = 500;
/** Signing in from these goes to the feed: they're the way in, not a place to return to. */
const ENTRANCES = /^\/(?:$|login(?:\/|$)|auth(?:\/|$)|account-deleted(?:\/|$))/;

/**
 * The path if it's a page on this site, otherwise null. It comes from the URL,
 * so a link could say anything: another site's address must never come back.
 */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_LENGTH || !value.startsWith("/")) return null;
  const base = "http://slopkins.invalid";
  if (!URL.canParse(value, base)) return null;
  const url = new URL(value, base);
  // The path can turn into another site's only once it's tidied up: "/.//evil.com".
  if (url.origin !== base || url.pathname.startsWith("//") || ENTRANCES.test(url.pathname)) return null;
  return url.pathname + url.search;
}

/** /login, coming back to `path` afterwards. */
export function loginPath(path: string) {
  const next = safeReturnPath(path);
  return next ? `/login?next=${encodeURIComponent(next)}` : "/login";
}
