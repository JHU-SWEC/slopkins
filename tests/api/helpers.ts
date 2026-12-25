// Helpers for tests that need a local Supabase (npx supabase start) and, for
// the routes, the website running against it. See tests/api/README.md.
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@slopkins/core/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const site = process.env.TEST_SITE_URL ?? "http://localhost:3000";

// These tests create and delete accounts, so never let them near a real project.
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error(`These tests only run against a local Supabase, not "${url}".`);
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient<Database>(url, process.env.SUPABASE_SECRET_KEY ?? "", options);

export type TestUser = { id: string; email: string; token: string; db: SupabaseClient<Database> };

/** A new signed-in account. Without a username it stays on its hidden placeholder. */
export async function newUser(username?: string): Promise<TestUser> {
  const email = `test-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const db = createClient<Database>(url, publishableKey, options);
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (username) {
    const named = await db.rpc("complete_profile_onboarding", { p_username: username, p_display_name: username });
    if (named.error) throw named.error;
  }
  return { id: created.data.user.id, email, token: data.session.access_token, db };
}

/** A username nobody else has. */
export const uniqueName = (prefix = "t") => `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

export async function deleteUser(user: TestUser) {
  await admin.auth.admin.deleteUser(user.id);
}

/** Calls an /api/v1 route as a user (or signed out). */
export async function api(path: string, { user, ...init }: RequestInit & { user?: TestUser } = {}) {
  const response = await fetch(`${site}/api/v1${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(user ? { Authorization: `Bearer ${user.token}` } : {}),
      ...init.headers,
    },
  });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, headers: response.headers, body };
}

/** A token like Supabase's, signed with the local project's well-known secret. */
export function madeToken(claims: object, secret = "super-secret-jwt-token-with-at-least-32-characters-long") {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
