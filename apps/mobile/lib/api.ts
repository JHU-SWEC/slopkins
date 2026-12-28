// Calls to /api/v1 on the website, for what a phone can't ask Supabase for.
import { SITE_URL } from "./env";
import { ApiError, request } from "./request";
import { supabase } from "./supabase";

export { ApiError, type ErrorCode } from "./request";

const TIMEOUT_MS = 20_000;

type Options = { method?: "GET" | "POST" | "DELETE"; body?: object };

/** Sends a request, signed in if someone is, and returns the parsed answer. Throws an ApiError. */
export async function api<T>(path: string, { method = "GET", body }: Options = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  return request<T>(`${SITE_URL}/api/v1${path}`, {
    method,
    headers: {
      ...(session && { Authorization: `Bearer ${session.access_token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  }, TIMEOUT_MS);
}

/** What to tell someone about an error from the API or Supabase. */
export function messageOf(error: unknown, fallback = "Something went wrong. Please try again."): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Turns a shared write's `{ error }` into a throw, so a mutation can undo itself. */
export async function orThrow<Result extends { error?: string }>(write: Promise<Result>): Promise<Result> {
  const result = await write;
  if (result.error) throw new ApiError("failed", result.error);
  return result;
}
