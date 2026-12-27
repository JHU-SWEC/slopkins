import type { SupabaseClient } from "@supabase/supabase-js";
import { todayISO } from "../dates";
import type { Profile } from "../profile/shared";

export type HallFriend = Pick<Profile, "id" | "username" | "display_name" | "avatar_url">;

/** Halls by slug, each with the people you follow who logged a meal there today, most recent first. */
export async function getFriendsByHall(supabase: SupabaseClient, viewerId: string): Promise<Map<string, HallFriend[]>> {
  const { data: follows } = await supabase.from("follows").select("followee_id").eq("follower_id", viewerId);
  const ids = (follows ?? []).map((f) => f.followee_id);
  if (ids.length === 0) return new Map();

  const { data } = await supabase
    .from("meals")
    .select("user_id, created_at, dining_halls(slug), profiles(username, display_name, avatar_url)")
    .eq("eaten_on", todayISO())
    .in("user_id", ids)
    .order("created_at", { ascending: false });
  // Both embeds are to-one (meals' foreign keys); the untyped client reads them as arrays.
  const meals = (data ?? []) as unknown as {
    user_id: string;
    dining_halls: { slug: string } | null;
    profiles: Omit<HallFriend, "id"> | null;
  }[];

  const byHall = new Map<string, HallFriend[]>();
  for (const meal of meals) {
    const slug = meal.dining_halls?.slug;
    if (!slug || !meal.profiles) continue;
    const list = byHall.get(slug) ?? [];
    if (list.some((f) => f.id === meal.user_id)) continue;
    list.push({ id: meal.user_id, ...meal.profiles });
    byHall.set(slug, list);
  }
  return byHall;
}

/** "Maya ate here today", "Maya and 2 more friends ate here today". */
export function friendsLine(names: string[]) {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} ate here today`;
  const more = names.length - 1;
  return `${names[0]} and ${more} more friend${more === 1 ? "" : "s"} ate here today`;
}
