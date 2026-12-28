import "server-only";
import {
  createClient as createSupabaseClient, isAuthError, isAuthRetryableFetchError, type SupabaseClient,
} from "@supabase/supabase-js";
import type { Database } from "@slopkins/core/database.types";

// For /api/v1, which the iPhone app calls. The login is the Supabase access
// token in the Authorization header and nothing else: cookies are ignored, so
// another website can't borrow a visitor's login.

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Supabase as a signed-out visitor. */
export function createPublicClient(): SupabaseClient<Database> {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    options,
  );
}

/** The token in "Authorization: Bearer …", or null. */
function bearerToken(request: Request) {
  return /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

export type TokenUser = {
  /** Acts as the user, so RLS applies. */
  supabase: SupabaseClient<Database>;
  userId: string;
  token: string;
};

/** Supabase Auth couldn't be asked about a token. /api/v1 answers 503 auth_unavailable. */
export class AuthUnavailable extends Error {}

/**
 * Whether asking Supabase Auth failed because it couldn't answer (no
 * connection, a 5xx, too many requests) rather than because the token is bad.
 */
export function isAuthOutage(error: unknown) {
  if (isAuthRetryableFetchError(error)) return true;
  if (isAuthError(error)) return error.status === 429 || (error.status ?? 0) >= 500;
  return error instanceof TypeError; // fetch itself failed
}

// One client for checking tokens, so the signing keys it fetches are kept
// (for 10 minutes) instead of fetched again on every request.
let verifier: SupabaseClient<Database> | undefined;

/**
 * Who sent the request, or null if there's no valid token. Like
 * getSignedInUser it checks the token's signature here, so a deleted account
 * or a sign-out elsewhere can go unnoticed until the token expires (up to an
 * hour). Deleting an account asks Supabase instead.
 *
 * Supabase Auth is asked only for keys it hasn't seen (or every time, for a
 * project still on the legacy HS256 secret). If it can't answer, this throws
 * AuthUnavailable: that's an outage, not everyone being signed out.
 */
export async function getTokenUser(request: Request): Promise<TokenUser | null> {
  const token = bearerToken(request);
  if (!token) return null;
  verifier ??= createPublicClient();
  let checked;
  try {
    checked = await verifier.auth.getClaims(token);
  } catch (error) {
    if (isAuthOutage(error)) throw new AuthUnavailable();
    return null; // getClaims throws on some malformed tokens
  }
  const { data, error } = checked;
  if (error && isAuthOutage(error)) throw new AuthUnavailable();
  // Only people: the publishable and secret keys can be JWTs too.
  if (error || !data?.claims.sub || data.claims.role !== "authenticated") return null;
  const supabase = createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { ...options, global: { headers: { Authorization: `Bearer ${token}` } } },
  );
  return { supabase, userId: data.claims.sub, token };
}
