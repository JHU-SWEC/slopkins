import "server-only";
import { API_ERRORS, type ApiErrorBody, type ApiErrorCode } from "@slopkins/core/api/types";
import { AuthUnavailable, getTokenUser, type TokenUser } from "@/lib/supabase/token";

// Shared by the /api/v1 routes. No CORS headers on purpose: only the app calls them.

/** What a shared server function returns when it can't do its job. */
export type Failure = { error: string; code: ApiErrorCode };

export function fail(code: ApiErrorCode, error: string): Failure {
  return { error, code };
}

/** PostgREST refused the token: it expired, or was signed out, after the route checked it. */
export function isLoginRefused(error: { code?: string } | null | undefined) {
  return error?.code === "PGRST301" || error?.code === "PGRST303";
}

const PRIVATE = { "Cache-Control": "private, no-store" };
/** The same for everyone, so Vercel can answer repeat requests for 30 seconds. */
const PUBLIC = { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30", Vary: "Authorization" };

export function apiError({ code, error }: Failure) {
  return Response.json({ error: { code, message: error } } satisfies ApiErrorBody, {
    status: API_ERRORS[code],
    headers: PRIVATE,
  });
}

export function privateJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: PRIVATE });
}

export function publicJson(body: unknown) {
  return Response.json(body, { headers: PUBLIC });
}

/**
 * Runs a route for a signed-in user: 401 without a valid token, 503 if
 * Supabase Auth can't check it, 500 (with no details) if it throws.
 */
export async function asUser(request: Request, handler: (user: TokenUser) => Promise<Response>) {
  return guarded(request, async () => {
    const user = await getTokenUser(request);
    if (!user) return apiError(fail("unauthorized", "Log in to do that."));
    return handler(user);
  });
}

/** 401 if a thrown database error says the login ran out, 500 with the usual shape instead of Next's error page (413 for a body over readJson's limit). The log has no user id or post text. */
export async function guarded(request: Request, handler: () => Promise<Response>) {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof BodyTooLarge) return apiError(fail("too_large", "That request is too big."));
    // A database call as the user was refused because the login ran out after the route checked it.
    if (typeof error === "object" && error !== null && isLoginRefused(error as { code?: string })) {
      return apiError(fail("unauthorized", "Log in again."));
    }
    if (error instanceof AuthUnavailable) return apiError(fail("auth_unavailable", "Couldn't check your login right now. Try again in a bit."));
    console.error("[api]", request.method, new URL(request.url).pathname, error instanceof Error ? error.message : "unknown error");
    return apiError(fail("failed", "Something went wrong. Please try again."));
  }
}

/** Largest body readJson takes unless a route says otherwise. Reports and saved dishes need well under 1 KB. */
export const MAX_BODY_BYTES = 8 * 1024;

class BodyTooLarge extends Error {}

/**
 * The request's JSON object, or null if it isn't one. A body over `maxBytes`
 * throws, and guarded() answers 413: it stops reading there, so a huge or
 * endless chunked body (no Content-Length) is never held in memory.
 */
export async function readJson(request: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new BodyTooLarge();
  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    for (let size = 0; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
