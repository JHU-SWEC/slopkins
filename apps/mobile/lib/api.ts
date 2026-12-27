// Calls to /api/v1 on the website, for what a phone can't ask Supabase for.
import { API_ERRORS, type ApiErrorBody, type ApiErrorCode } from "@slopkins/core/api/types";
import { SITE_URL } from "./env";
import { supabase } from "./supabase";

/** `offline`: no answer at all, so the request may or may not have gone through. */
export type ErrorCode = ApiErrorCode | "offline";

export class ApiError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const TIMEOUT_MS = 20_000;
const OFFLINE_MESSAGE = "Can't reach Slopkins. Check your connection and try again.";

type Options = { method?: "GET" | "POST" | "DELETE"; body?: object };

/** Sends a request, signed in if someone is, and returns the parsed answer. Throws an ApiError. */
export async function api<T>(path: string, { method = "GET", body }: Options = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SITE_URL}/api/v1${path}`, {
      method,
      signal: stop.signal,
      headers: {
        ...(session && { Authorization: `Bearer ${session.access_token}` }),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (response.ok && answer !== null) return answer as T;
    const error = (answer as Partial<ApiErrorBody> | null)?.error;
    // A newer server can send a code this version doesn't know.
    if (error?.message) throw new ApiError(error.code in API_ERRORS ? error.code : "failed", error.message);
    throw new ApiError("failed", "Something went wrong. Please try again.");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("offline", OFFLINE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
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
