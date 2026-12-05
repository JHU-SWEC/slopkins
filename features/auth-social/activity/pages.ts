import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfDay, todayISO } from "@/lib/dates";
import { halls } from "@/lib/halls";
import { getNotificationMenu } from "@/lib/menus";
import { decodeCursor, encodeCursor, isBigintId, isTimestamp, isUuid } from "@/lib/page-cursor";
import { PaginationError } from "@/lib/pagination";
import type { MenuPlace } from "@/features/ranking/favorites";
import type { ActivityItem, FavoriteOnMenuItem } from "./queries";
import { activityTimestamp } from "./shared";
import type { ActivityBadgeData, ActivityWatermarks } from "./page-types";

type State = Omit<ActivityWatermarks, "viewer"> & { asOf: string };
type SocialPage = { items: ActivityItem[]; nextCursor: string | null };
type Favorites = { items: FavoriteOnMenuItem[]; status: "complete" | "partial" | "unavailable" };
const ONE_HOUR = 60 * 60_000;
const RECEIPT_LIFETIME = 10 * 60_000;

async function readState(supabase: SupabaseClient): Promise<State> {
  const { data, error } = await supabase.rpc("get_activity_state");
  if (error) throw error;
  return data as State;
}

async function readSocial(supabase: SupabaseClient, viewer: string, asOf: string, parts: string[], legacy = false): Promise<SocialPage> {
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

async function readFavorites(supabase: SupabaseClient, viewer: string, asOf: string): Promise<Favorites> {
  const date = todayISO(new Date(asOf));
  const atMidnight = activityTimestamp(startOfDay(date));
  const { count, error: countError } = await supabase.from("dish_favorites")
    .select("dish_id", { head: true, count: "exact" }).eq("user_id", viewer).lte("created_at", asOf);
  if (countError) throw countError;
  if (count === 0) return { status: "complete", items: [] };
  const menus = await Promise.all(halls.map(async (hall) => ({
    hall,
    ...await getNotificationMenu(hall, date, Date.parse(asOf)).catch(() => ({ tabs: [], complete: false })),
  })));
  const byFood = new Map<number, MenuPlace[]>();
  for (const { hall, tabs } of menus) {
    for (const tab of tabs) {
      for (const dish of tab.dishes) {
        const places = byFood.get(dish.id) ?? [];
        const place = places.find((item) => item.hall.slug === hall.slug);
        if (!place) places.push({ hall: { slug: hall.slug, name: hall.name }, labels: [tab.label] });
        else if (!place.labels.includes(tab.label)) place.labels.push(tab.label);
        byFood.set(dish.id, places);
      }
    }
  }
  const ids = [...byFood.keys()];
  const items: FavoriteOnMenuItem[] = [];
  const batchSize = 100;
  const reads = Array.from({ length: Math.ceil(ids.length / batchSize) }, (_, index) => ids.slice(index * batchSize, (index + 1) * batchSize));
  for (let start = 0; start < reads.length; start += 4) {
    await Promise.all(reads.slice(start, start + 4).map(async (batch) => {
      let after = 0;
      for (;;) {
        const { data, error } = await supabase.from("dish_favorites")
          .select("dish_id, created_at, dish:dishes!inner(nutrislice_food_id, name)")
          .eq("user_id", viewer).lte("created_at", asOf).in("dish.nutrislice_food_id", batch)
          .gt("dish_id", after).order("dish_id").limit(batchSize);
        if (error) throw error;
        for (const row of data ?? []) {
          const dish = (Array.isArray(row.dish) ? row.dish[0] : row.dish) as
            { nutrislice_food_id: number; name: string } | undefined;
          const places = dish ? byFood.get(dish.nutrislice_food_id) : undefined;
          if (!dish || !places) continue;
          const created = activityTimestamp(row.created_at);
          items.push({
            kind: "favorite", key: `favorite-${dish.nutrislice_food_id}-${date}`,
            at: created > atMidnight ? created : atMidnight, dishName: dish.name, places,
          });
        }
        if (!data || data.length < batchSize) break;
        after = data[data.length - 1].dish_id;
      }
    }));
  }
  return {
    status: menus.every((menu) => menu.complete) ? "complete"
      : menus.some((menu) => menu.complete || menu.tabs.length > 0) ? "partial" : "unavailable",
    items: items.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key)),
  };
}

export async function getActivityVisit(supabase: SupabaseClient, viewer: string, legacy = false) {
  const state = await readState(supabase);
  const [social, favorites] = await Promise.all([
    readSocial(supabase, viewer, state.asOf, [], legacy).catch((error) => {
      console.warn("[activity] social history", error);
      return null;
    }),
    readFavorites(supabase, viewer, state.asOf).catch((error): Favorites => {
      console.warn("[activity] menu matches", error);
      return { items: [], status: "unavailable" };
    }),
  ]);
  const eligible = {
    viewer,
    social: social ? state.asOf : null,
    favorites: favorites.status === "complete" ? state.asOf : null,
  };
  return { state, social, favorites, eligible, now: Date.parse(state.asOf) };
}

export type ActivityVisit = Awaited<ReturnType<typeof getActivityVisit>>;

export async function getActivityBadge(supabase: SupabaseClient, viewer: string): Promise<ActivityBadgeData> {
  const state = await readState(supabase);
  const [social, favorites] = await Promise.all([
    supabase.rpc("count_activity_events", { p_as_of: state.asOf, p_seen: state.social ?? undefined }),
    readFavorites(supabase, viewer, state.asOf).catch(() => null),
  ]);
  const count = favorites?.status === "complete"
    ? favorites.items.filter((item) => state.favorites === null || item.at > state.favorites).length : null;
  return {
    viewer, serviceDate: todayISO(new Date(state.asOf)),
    social: {
      asOf: state.asOf, seen: state.social,
      ...(social.error ? { status: "unavailable", count: null } : { status: "ok", count: Number(social.data) }),
    },
    favorites: {
      asOf: state.asOf, seen: state.favorites,
      ...(count === null ? { status: "unavailable", count } : { status: "ok", count }),
    },
  };
}

function signature(payload: string) {
  const secret = process.env.ACTIVITY_RECEIPT_SECRET || process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("Activity acknowledgment signing key is missing.");
  return createHmac("sha256", secret).update("activity-ack:").update(payload).digest("base64url");
}

export function makeActivityReceipt(eligible: ActivityWatermarks) {
  if (!eligible.social && !eligible.favorites) return null;
  const payload = Buffer.from(JSON.stringify({ ...eligible, expires: Date.now() + RECEIPT_LIFETIME })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function readActivityReceipt(receipt: string): ActivityWatermarks {
  if (typeof receipt !== "string" || receipt.length > 1024 || !/^[\w-]+\.[\w-]+$/.test(receipt)) {
    throw new PaginationError(400, "Invalid acknowledgment.");
  }
  const [payload, proof] = receipt.split(".");
  const expected = signature(payload);
  if (proof.length !== expected.length || !timingSafeEqual(Buffer.from(proof), Buffer.from(expected))) {
    throw new PaginationError(400, "Invalid acknowledgment.");
  }
  const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ActivityWatermarks & { expires: number };
  if (!Number.isFinite(value.expires) || value.expires < Date.now()) {
    throw new PaginationError(410, "This acknowledgment has expired.");
  }
  return value;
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
