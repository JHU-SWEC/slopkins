// Notifications: what people did (from Supabase) and your favorites on today's
// menus (from the website, which reads the menus).
import { acknowledgeActivity, getOlderActivity, readSocial, readState } from "@slopkins/core/activity/social";
import type { ActivityItem } from "@slopkins/core/activity/types";
import type { ApiFavorites } from "@slopkins/core/api/types";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "./api";
import { usePages } from "./pages";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

type SocialPage = { items: ActivityItem[]; nextCursor: string | null; asOf?: string; /** When you last looked. */ seen?: string | null };

export function useSocialActivity() {
  const viewer = useViewerId();
  return usePages(["activity", viewer, "social"], async (cursor): Promise<SocialPage> => {
    if (cursor) return getOlderActivity(supabase, viewer!, cursor);
    const { asOf, social } = await readState(supabase);
    return { ...(await readSocial(supabase, viewer!, asOf, [])), asOf, seen: social };
  }, { enabled: viewer !== null, staleTime: 0 });
}

export function useFavoritesOnMenu() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["activity", viewer, "favorites"],
    queryFn: async () => {
      const [favorites, { favorites: seen }] = await Promise.all([api<ApiFavorites>("/activity/favorites"), readState(supabase)]);
      return { ...favorites, seen };
    },
    enabled: viewer !== null,
    staleTime: 10 * 60_000,
  });
}

export const isNew = (item: ActivityItem, seen: string | null | undefined) => !seen || item.at > seen;

const unreadKey = (viewer: string | null) => ["unread", viewer];

/** How many notifications arrived since you last looked, for the bell. */
export function useUnread(): number {
  const viewer = useViewerId();
  const social = useQuery({
    queryKey: unreadKey(viewer),
    queryFn: async () => {
      const { asOf, social: seen } = await readState(supabase);
      const { data, error } = await supabase.rpc("count_activity_events", { p_as_of: asOf, p_seen: seen ?? undefined });
      if (error) throw error;
      return Number(data);
    },
    enabled: viewer !== null,
    // Stops by itself while the app is in the background.
    refetchInterval: 60_000,
  });
  const { data: favorites } = useFavoritesOnMenu();
  const onMenu = favorites?.status === "complete" ? favorites.items.filter((item) => isNew(item, favorites.seen)).length : 0;
  return (social.data ?? 0) + onMenu;
}

export const reloadUnread = (queries: QueryClient) => void queries.invalidateQueries({ queryKey: ["unread"] });

/**
 * Remembers that you've seen everything up to what's on screen, on every
 * device. What's new keeps its highlight until you come back.
 */
export function useMarkSeen(social: string | undefined, favorites: ReturnType<typeof useFavoritesOnMenu>["data"]) {
  const viewer = useViewerId();
  const queries = useQueryClient();
  // A menu that couldn't be read may still hold a favorite, so don't mark those seen.
  const favoritesUpTo = favorites?.status === "complete" ? favorites.asOf : null;
  useEffect(() => {
    if (!viewer || (!social && !favoritesUpTo)) return;
    acknowledgeActivity(supabase, { viewer, social: social ?? null, favorites: favoritesUpTo }).then(
      () => reloadUnread(queries),
      () => {}, // the badge stays, and the next visit tries again
    );
  }, [viewer, social, favoritesUpTo, queries]);
  // Leaving the screen is when favorites stop being new.
  useEffect(() => () => void queries.invalidateQueries({ queryKey: ["activity"], refetchType: "active" }), [queries]);
}
