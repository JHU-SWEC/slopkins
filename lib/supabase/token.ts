import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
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

/**
 * Who sent the request, or null. Like getSignedInUser it checks the token's
 * signature here, so a deleted account or a sign-out elsewhere can go
 * unnoticed until the token expires (up to an hour). Deleting an account asks
 * Supabase instead.
 */
export async function getTokenUser(request: Request): Promise<TokenUser | null> {
  const token = bearerToken(request);
  if (!token) return null;
  try {
    const { data, error } = await createPublicClient().auth.getClaims(token);
    // Only people: the publishable and secret keys can be JWTs too.
    if (error || !data?.claims.sub || data.claims.role !== "authenticated") return null;
    const supabase = createSupabaseClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { ...options, global: { headers: { Authorization: `Bearer ${token}` } } },
    );
    return { supabase, userId: data.claims.sub, token };
  } catch {
    return null; // getClaims throws on some malformed tokens
  }
}
