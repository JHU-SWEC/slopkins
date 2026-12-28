/** Deleting needs a sign-in this recent, so a borrowed phone or a stolen token isn't enough. */
const RECENT_SIGN_IN_MS = 10 * 60_000;

/**
 * The `amr` methods that are someone proving who they are (from auth-js's
 * AMRMethods). Not a token refresh, not following an emailed link to change an
 * address, accept an invite or reset a password (email_change, invite,
 * recovery), not an anonymous session or a third-party app's grant. A method
 * Supabase adds later doesn't count until it's added here.
 */
const SIGN_IN_METHODS: ReadonlySet<unknown> = new Set([
  "oauth", "password", "otp", "magiclink", "sso/saml", "web3", "totp", "mfa/totp", "mfa/phone", "mfa/webauthn",
]);

/**
 * Whether a token's sign-in is recent. Reads `amr`, which keeps the time of the
 * sign-in; `iat` won't do, because every hourly refresh resets it.
 * Only pass claims from a token that has been checked.
 */
export function signedInRecently(claims: { amr?: unknown } | null | undefined, now = Date.now()) {
  const entries = Array.isArray(claims?.amr) ? claims.amr : [];
  const times = entries.flatMap((entry: unknown) => {
    const { method, timestamp } = (entry ?? {}) as { method?: unknown; timestamp?: unknown };
    return SIGN_IN_METHODS.has(method) && typeof timestamp === "number" ? [timestamp * 1000] : [];
  });
  const latest = Math.max(...times);
  // A minute of slack for clocks that disagree.
  return latest <= now + 60_000 && now - latest <= RECENT_SIGN_IN_MS;
}
