import type { SupabaseClient } from "@supabase/supabase-js";
import { getFavorites, type FavoriteDish } from "@/features/ranking/favorites";
import {
  BASIC_PROFILE_COLUMNS,
  DETAIL_PROFILE_COLUMNS,
  NO_DETAILS,
  type Profile,
  type ProfileData,
} from "./shared";
import { getUserPosts, type PostList } from "@/features/feed/queries";
import { getRankedPlates, getWantToTryTab } from "@/features/ranking/queries";
import type { RankedPlate, SavedPlate, WantToTryItem } from "@/features/ranking/types";

type BasicProfile = Omit<Profile, "grade" | "major" | "bio">;

/** The columns every profile has (username, display name, photo, join date). */
export async function getBasicProfile(
  supabase: SupabaseClient,
  by: { username: string } | { id: string },
): Promise<BasicProfile | null> {
  const query = supabase.from("profiles").select(BASIC_PROFILE_COLUMNS);
  const { data } = await ("username" in by
    ? query.eq("username", by.username.toLowerCase())
    : query.eq("id", by.id)
  ).maybeSingle<BasicProfile>();
  return data;
}

/**
 * Grade, major, and bio. These columns only exist once the profile-page
 * migration is applied; until then this returns ready: false instead of failing.
 */
export async function getProfileDetails(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select(DETAIL_PROFILE_COLUMNS)
    .eq("id", id)
    .maybeSingle<Pick<Profile, "grade" | "major" | "bio">>();
  return { ready: !error, details: data ?? NO_DETAILS };
}

/**
 * The profile header: who they are, their details, and follower/following
 * counts, in one query. Returns null if the profile doesn't exist.
 */
export async function getProfileData(
  supabase: SupabaseClient,
  by: { username: string } | { id: string },
): Promise<Omit<ProfileData, "rank"> | null> {
  // follows: follower_id follows followee_id. Counting the rows that point at
  // this profile through each foreign key gives followers and following.
  const query = supabase
    .from("profiles")
    .select(
      `${BASIC_PROFILE_COLUMNS}, ${DETAIL_PROFILE_COLUMNS}, followers:follows!follows_followee_id_fkey(count), following:follows!follows_follower_id_fkey(count)`,
    );
  type Row = Profile & { followers: { count: number }[]; following: { count: number }[] };
  const { data } = await ("username" in by
    ? query.eq("username", by.username.toLowerCase())
    : query.eq("id", by.id)
  ).maybeSingle<Row>();
  if (!data) return null;

  const { followers, following, ...profile } = data;
  return {
    profile: { ...NO_DETAILS, ...profile },
    followers: followers[0]?.count ?? 0,
    following: following[0]?.count ?? 0,
  };
}

/** Their "#3" on the leaderboard, or null until they've ranked a plate. */
export async function getProfileRank(supabase: SupabaseClient, id: string): Promise<ProfileData["rank"]> {
  const { data } = await supabase.rpc("profile_rank", { target: id }).maybeSingle<{
    dishes_ranked: number;
    rank: number;
    total_users: number;
  }>();
  // No rank until you've ranked a plate (otherwise everyone ties for #1 at 0).
  return data && data.dishes_ranked > 0 ? { position: data.rank } : null;
}

export type ProfileTabsData = {
  /** Their logged meals, shown like the feed (Activity tab). */
  posts: PostList;
  /** Every plate they ranked, best first (Activity's eatmap and the Rankings tab). */
  rankedPlates: RankedPlate[];
  /** Dishes they bookmarked on menus, and plates saved from posts (Want to Try tab). */
  wantToTry: WantToTryItem[];
  savedPlates: SavedPlate[];
  /** Your favorite dishes (Favorites tab); null on someone else's profile, since favorites are private. */
  favorites: FavoriteDish[] | null;
};

/** Everything under the profile header. Only needs the id, so it can start right away. */
export async function getProfileTabsData(
  supabase: SupabaseClient,
  id: string,
  { isOwner = false }: { isOwner?: boolean } = {},
): Promise<ProfileTabsData> {
  const [posts, rankedPlates, { wantToTry, savedPlates }, favorites] = await Promise.all([
    getUserPosts(supabase, id),
    getRankedPlates(supabase, id),
    getWantToTryTab(supabase, id),
    // A failed favorites load shows an empty tab rather than breaking the profile.
    isOwner
      ? getFavorites(supabase, id).catch((error) => {
          console.error("[profile] favorites", (error as Error).message);
          return [];
        })
      : null,
  ]);
  return { posts, rankedPlates, wantToTry, savedPlates, favorites };
}
