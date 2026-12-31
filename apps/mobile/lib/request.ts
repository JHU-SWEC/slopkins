// One request to /api/v1 and what its answer means. Apart from api.ts, which
// adds the address and the login, so it can be tested.
import { API_ERRORS, type ApiErrorBody, type ApiErrorCode } from "@slopkins/core/api/types";

/** `offline`: no answer at all, so the request may or may not have gone through. */
export type ErrorCode = ApiErrorCode | "offline";

export class ApiError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const OFFLINE_MESSAGE = "Can't reach Slopkins. Check your connection and try again.";

/** Sends it, and returns the parsed answer. Throws an ApiError. */
export async function request<T>(url: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  let text: string;
  let response: Response;
  try {
    // The timer runs until the whole answer is in, not just its first line.
    response = await fetch(url, { ...init, signal: stop.signal });
    text = await response.text();
  } catch {
    // Cut off before the answer was complete, so it's not known whether it worked.
    throw new ApiError("offline", OFFLINE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
  let answer: unknown = null;
  try {
    answer = JSON.parse(text);
  } catch {
    // Not JSON: a proxy's error page, say.
  }
  if (response.ok && answer !== null) return answer as T;
  const error = (answer as Partial<ApiErrorBody> | null)?.error;
  // A newer server can send a code this version doesn't know.
  if (typeof error?.message === "string" && error.message) throw new ApiError(error.code in API_ERRORS ? error.code : "failed", error.message);
  throw new ApiError("failed", "Something went wrong. Please try again.");
}
