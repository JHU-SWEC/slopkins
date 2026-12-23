// The social half of notifications: people's follows, likes, comments, tags and
// saves. Favorites on today's menu need the server (features/auth-social/activity/pages.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeCursor, encodeCursor, isBigintId, isTimestamp, isUuid } from "../page-cursor";
import { PaginationError } from "../pagination";
import type { ActivityItem, ActivityWatermarks } from "./types";

export type ActivityState = Omit<ActivityWatermarks, "viewer"> & { asOf: string };
export type SocialPage = { items: ActivityItem[]; nextCursor: string | null };
const ONE_HOUR = 60 * 60_000;

export async function readState(supabase: SupabaseClient): Promise<ActivityState> {
  const { data, error } = await supabase.rpc("get_activity_state");
  if (error) throw error;
  return data as ActivityState;
}

export async function readSocial(supabase: SupabaseClient, viewer: string, asOf: string, parts: string[], legacy = false): Promise<SocialPage> {
  const [at, kind, key] = parts;
  const { data, error } = await supabase.rpc("get_activity_page", {
    p_as_of: asOf, p_before_at: at, p_before_kind: kind, p_before_key: key, p_legacy: legacy,
  });
  if (error) throw error;
  const result = data as { valid: boolean; items: ActivityItem[]; hasMore: boolean; after: { at: string; kind: string; key: string } | null };
  if (!result.valid) throw new PaginationError(410, "This notification list has expired.");
  return {
    items: result.items,
    nextCursor: result.hasMore && result.after ? encodeCursor(`activity:${viewer}`,
      [asOf, result.after.at, result.after.kind, result.after.key]) : null,
  };
}

export async function getOlderActivity(supabase: SupabaseClient, viewer: string, cursor: string) {
  const [asOf, at, kind, key] = decodeCursor(cursor, `activity:${viewer}`, [
    isTimestamp, isTimestamp, (value) => ["follow", "comment", "reply", "mention", "tag", "save", "like"].includes(value),
    (value) => isUuid(value) || isBigintId(value),
  ]);
  if (kind === "follow" ? !isUuid(key) : !isBigintId(key)) throw new PaginationError(400, "Invalid activity cursor.");
  if (Date.now() - Date.parse(asOf) > ONE_HOUR) throw new PaginationError(410, "This notification list has expired.");
  return readSocial(supabase, viewer, asOf, [at, kind, key]);
}

export async function acknowledgeActivity(supabase: SupabaseClient, eligible: ActivityWatermarks) {
  if (!eligible.social && !eligible.favorites) return null;
  const { data, error } = await supabase.rpc("acknowledge_activity_page", {
    p_expected: eligible.viewer,
    p_social: eligible.social ?? undefined,
    p_favorites: eligible.favorites ?? undefined,
  });
  if (error) throw error;
  return data as ActivityWatermarks;
}
