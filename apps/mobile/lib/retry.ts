import { ApiError } from "./request";

/**
 * Whether a failed query is worth another try: only if the same request could
 * come out differently. A 4xx from Supabase or a stale page cursor will fail
 * the same way again, and would only hold the error back for a few seconds.
 */
export function shouldRetry(failures: number, error: unknown): boolean {
  if (failures >= 2) return false;
  if (error instanceof ApiError) return ["offline", "failed", "menu_unavailable"].includes(error.code);
  const status = (error as { status?: unknown } | null)?.status;
  return !(typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429);
}
