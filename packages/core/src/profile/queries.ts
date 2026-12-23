import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BASIC_PROFILE_COLUMNS,
  DETAIL_PROFILE_COLUMNS,
  NO_DETAILS,
  type Profile,
  type ProfileData,
} from "./shared";
import { getPostPage } from "../feed/pages";
import { getBookmarkPage, getEatmap, getRankingPage, type RankingOrder } from "../ranking/pages";

export type ProfileTab = "activity" | "rankings" | "want-to-try";

type BasicProfile = Omit<Profile, "grade" | "major" | "bio">;

/** The columns every profile has (username, display name, photo, join date). */
export async function getBasicProfile(
  supabase: SupabaseClient,
  by: { username: string } | { id: string },
): Promise<BasicProfile | null> {
  const query = supabase.from("profiles").select(BASIC_PROFILE_COLUMNS);
  const { data, error } = await ("username" in by
    ? query.eq("username", by.username.toLowerCase())
    : query.eq("id", by.id)
  ).maybeSingle<BasicProfile>();
  if (error) throw error;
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
): Promise<Omit<ProfileData, "plates"> | null> {
  // follows: follower_id follows followee_id. Counting the rows that point at
  // this profile through each foreign key gives followers and following.
  type Row = Profile & { followers: { count: number }[]; following: { count: number }[] };
  function fetchProfile(extraColumns: string) {
    const query = supabase.from("profiles").select(
      `${BASIC_PROFILE_COLUMNS}, ${DETAIL_PROFILE_COLUMNS}${extraColumns}, followers:follows!follows_followee_id_fkey(count), following:follows!follows_follower_id_fkey(count)`,
    );
    return ("username" in by
      ? query.eq("username", by.username.toLowerCase())
      : query.eq("id", by.id)
    ).maybeSingle<Row>();
  }

  let result = await fetchProfile(", is_developer, profile_skin_enabled");
  // Keep profile reads available while migrations roll out.
  if (result.error?.code === "42703") result = await fetchProfile(", is_developer");
  const { data } = result.error?.code === "42703" ? await fetchProfile("") : result;
  if (!data) return null;

  const { followers, following, ...profile } = data;
  return {
    profile: { ...NO_DETAILS, ...profile },
    followers: followers[0]?.count ?? 0,
    following: following[0]?.count ?? 0,
  };
}

/** How many plates they've ranked (not counting deleted posts). */
export async function getPlateCount(supabase: SupabaseClient, id: string): Promise<number> {
  const { data, error } = await supabase.rpc("count_profile_plates", { p_profile: id });
  if (error) throw error;
  return Number(data ?? 0);
}

export function profileSelection(search: Record<string, string | string[] | undefined>) {
  const tab: ProfileTab = search.tab === "rankings" || search.tab === "want-to-try" ? search.tab : "activity";
  const order: RankingOrder = search.order === "worst" ? "worst" : "best";
  return { tab, order };
}

export async function getProfileTab(
  supabase: SupabaseClient, id: string, viewer: string | null,
  { tab, order }: ReturnType<typeof profileSelection>,
) {
  if (tab === "rankings") return { tab, order, rankings: await getRankingPage(supabase, id, viewer, order) };
  if (tab === "want-to-try") {
    const [dishes, plates] = await Promise.all([
      getBookmarkPage(supabase, id, viewer, "dishes"),
      getBookmarkPage(supabase, id, viewer, "plates"),
    ]);
    return { tab, dishes, plates };
  }
  const [posts, eatmap] = await Promise.all([getPostPage(supabase, viewer, id), getEatmap(supabase, id)]);
  return { tab, posts, eatmap };
}
