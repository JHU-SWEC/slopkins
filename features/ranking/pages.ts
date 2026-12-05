import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeCursor, encodeCursor, isBigintId, isTimestamp } from "@/lib/page-cursor";
import { PaginationError, type Page } from "@/lib/pagination";
import type { RankedPlate, SavedPlate, WantToTryItem } from "./types";

export type RankingOrder = "best" | "worst";
export type EatmapData = { today: string; firstDay: string; days: Record<string, number>; total: number | null };
export type EatmapPlate = Pick<RankedPlate, "meal_id" | "score" | "sentiment" | "meal" | "hall_slug" | "dish_names" | "tabs">;
export type RankingPage<T = RankedPlate> = Page<T> & { total: number; revision: string };
export type BookmarkKind = "dishes" | "plates";
export type BookmarkPage<K extends BookmarkKind> = Page<K extends "dishes" ? WantToTryItem : SavedPlate> & { total: number };

export async function getBookmarkPage<K extends BookmarkKind>(
  supabase: SupabaseClient, profile: string, viewer: string | null, kind: K, cursor?: string,
): Promise<BookmarkPage<K>> {
  const scope = `bookmarks:${profile}:${viewer ?? "anon"}:${kind}`;
  const [at, id] = cursor === undefined ? [] : decodeCursor(cursor, scope, [isTimestamp, isBigintId]);
  const { data, error } = await supabase.rpc("get_bookmark_page", {
    p_profile: profile, p_plates: kind === "plates", p_before_at: at, p_before_id: id,
  });
  if (error) throw error;
  const result = data as Omit<BookmarkPage<K>, "nextCursor"> & { hasMore: boolean; after: { at: string; id: string } | null };
  return {
    items: result.items, total: result.total,
    nextCursor: result.hasMore && result.after ? encodeCursor(scope, [result.after.at, result.after.id]) : null,
  };
}

export async function getEatmap(supabase: SupabaseClient, profile: string, includeTotal = false) {
  const { data, error } = await supabase.rpc("get_eatmap", { p_profile: profile, p_include_total: includeTotal });
  if (error) throw error;
  return data as EatmapData;
}

export async function getRankingPage<T = RankedPlate>(
  supabase: SupabaseClient, profile: string, viewer: string | null, order: RankingOrder,
  cursor?: string, day?: { date: string; windowEnd: string },
): Promise<RankingPage<T>> {
  const scope = `rankings:${profile}:${viewer ?? "anon"}:${order}:${day?.date ?? ""}:${day?.windowEnd ?? ""}`;
  const [score, mealId, revision] = cursor === undefined ? [] : decodeCursor(cursor, scope, [
    (value) => /^(?:[0-9]|10)(?:\.\d{1,30})?$/.test(value),
    isBigintId,
    (value) => /^[0-9a-f]{32}$/.test(value),
  ]);
  const { data, error } = await supabase.rpc("get_rankings_page", {
    p_profile: profile, p_worst: order === "worst", p_day: day?.date, p_window_end: day?.windowEnd,
    p_score: score, p_meal_id: mealId,
  });
  if (error) throw error;
  const result = data as {
    items: T[]; total: number; revision: string; windowValid: boolean; hasMore: boolean;
    after: { score: string; id: string } | null;
  };
  if (!result.windowValid) throw new PaginationError(409, "The dining calendar has changed.");
  if (revision && revision !== result.revision) throw new PaginationError(409, "Rankings have changed.");
  return {
    items: result.items, total: result.total, revision: result.revision,
    nextCursor: result.hasMore && result.after
      ? encodeCursor(scope, [result.after.score, result.after.id, result.revision]) : null,
  };
}
