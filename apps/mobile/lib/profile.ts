// One person's profile and what's on it. Every key starts with "profile", so
// one invalidate reloads whatever changed.
import { getBadges } from "@slopkins/core/badges/queries";
import { getPlateCount, getProfileData, type ProfileTab } from "@slopkins/core/profile/queries";
import { saveProfile, type ProfileEdit } from "@slopkins/core/profile/writes";
import { removeSavedPlate } from "@slopkins/core/feed/writes";
import { removeWantToTry } from "@slopkins/core/ranking/dish-lists";
import {
  getBookmarkPage, getEatmap, getRankingPage, type BookmarkKind, type EatmapPlate, type RankingOrder,
} from "@slopkins/core/ranking/pages";
import { didIBlock } from "@slopkins/core/safety/blocks";
import { getRelationships } from "@slopkins/core/social/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { tell } from "./alerts";
import { ApiError, messageOf } from "./api";
import { usePages } from "./pages";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

export type { ProfileTab };

/** Who they are and how you stand with them. Null if there's no such profile. */
export function useProfile(by: { id: string } | { username: string }) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["profile", viewer, by],
    queryFn: async () => {
      const data = await getProfileData(supabase, by);
      if (!data) {
        // "Doesn't exist" and "couldn't ask" look the same above. Only believe the first.
        const { error } = await supabase.from("profiles").select("id", { head: true }).limit(1);
        if (error) throw error;
        return null;
      }
      const { id } = data.profile;
      const [plates, { iFollow, followsMe }, iBlocked] = await Promise.all([
        getPlateCount(supabase, id), getRelationships(supabase, viewer, [id]), didIBlock(supabase, viewer, id),
      ]);
      return { ...data, plates, iFollow: iFollow.has(id), followsMe: followsMe.has(id), iBlocked };
    },
  });
}

export function useBadges(id: string) {
  return useQuery({ queryKey: ["profile", "badges", id], queryFn: () => getBadges(supabase, id) });
}

export function useRankings(id: string, order: RankingOrder, enabled = true) {
  const viewer = useViewerId();
  return usePages(["profile", "rankings", viewer, id, order], (cursor) => getRankingPage(supabase, id, viewer, order, cursor), { enabled });
}

export function useBookmarks<K extends BookmarkKind>(id: string, kind: K, enabled = true) {
  const viewer = useViewerId();
  return usePages(["profile", "bookmarks", viewer, id, kind], (cursor) => getBookmarkPage(supabase, id, viewer, kind, cursor), { enabled });
}

export function useEatmap(id: string, enabled = true) {
  return useQuery({ queryKey: ["profile", "eatmap", id], queryFn: () => getEatmap(supabase, id), enabled });
}

/** The plates behind one square. `today` is the map's own last day. */
export function useEatmapDay(id: string, date: string, today: string) {
  const viewer = useViewerId();
  return usePages(["profile", "eatmap-day", viewer, id, date, today],
    (cursor) => getRankingPage<EatmapPlate>(supabase, id, viewer, "best", cursor, { date, windowEnd: today }));
}

/** Takes a dish or a saved plate off your Want to Try. */
export function useRemoveBookmark() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, id }: { kind: BookmarkKind; id: number }) => {
      const { error } = await (kind === "dishes" ? removeWantToTry(supabase, viewer!, id) : removeSavedPlate({ supabase, userId: viewer! }, id));
      if (error) throw new ApiError("failed", error);
    },
    // Resolves once the list has reloaded, so the row stays dimmed until it goes.
    onSuccess: async () => {
      void queries.invalidateQueries({ queryKey: ["dish-list"] });
      void queries.invalidateQueries({ queryKey: ["posts"] });
      await queries.invalidateQueries({ queryKey: ["profile", "bookmarks"] });
    },
    onError: (error) => tell(messageOf(error)),
  });
}

export function useSaveProfile() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (edit: ProfileEdit) => {
      const { error } = await saveProfile({ supabase, userId: viewer! }, edit);
      if (error) throw new ApiError("failed", error);
    },
    // Your name and photo are on posts and comments too. Runs after an error as
    // well: the name can save when the bio doesn't.
    onSettled: () => queries.invalidateQueries(),
  });
}
