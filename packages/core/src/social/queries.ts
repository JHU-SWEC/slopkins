import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeCursor, encodeCursor, isTimestamp, isUuid } from "../page-cursor";
import type { Page } from "../pagination";
import { isPlaceholderUsername, type Profile } from "../profile/shared";

/** A person in a list (followers, following, search results). */
export type Person = PersonBasics & {
  /** You (the viewer) follow them. */
  iFollow: boolean;
  /** They follow you. */
  followsMe: boolean;
  /** An extra line of context, e.g. "6 plates this week". */
  detail?: string;
};

type PersonBasics = Pick<Profile, "id" | "username" | "display_name" | "avatar_url" | "is_developer">;

const PERSON_COLUMNS = "id, username, display_name, avatar_url";
const LIST_LIMIT = 200;

export async function getFollowPage(
  supabase: SupabaseClient, profile: string, kind: "followers" | "following",
  viewer: string | null, cursor?: string,
): Promise<Page<Person>> {
  const scope = `follows:${profile}:${viewer ?? "anon"}:${kind}`;
  const [at, id] = cursor === undefined ? [] : decodeCursor(cursor, scope, [isTimestamp, isUuid]);
  const { data, error } = await supabase.rpc("get_follow_page", {
    p_profile: profile, p_following: kind === "following", p_before_at: at, p_before_id: id,
  });
  if (error) throw error;
  const result = data as { items: PersonBasics[]; hasMore: boolean; after: { at: string; id: string } | null };
  return {
    items: await withRelationships(supabase, viewer, result.items, true),
    nextCursor: result.hasMore && result.after ? encodeCursor(scope, [result.after.at, result.after.id]) : null,
  };
}

// Supabase can return a joined row as an object or a one-item list. Normalize it.
function one<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

/**
 * For each of `ids`, whether the viewer follows them and whether they follow
 * the viewer. Two small queries, no matter how many people are in the list.
 */
export async function getRelationships(
  supabase: SupabaseClient,
  viewerId: string | null,
  ids: string[],
  strict = false,
) {
  const iFollow = new Set<string>();
  const followsMe = new Set<string>();
  if (!viewerId || ids.length === 0) return { iFollow, followsMe };

  const [mine, theirs] = await Promise.all([
    supabase.from("follows").select("followee_id").eq("follower_id", viewerId).in("followee_id", ids),
    supabase.from("follows").select("follower_id").eq("followee_id", viewerId).in("follower_id", ids),
  ]);
  if (strict && (mine.error || theirs.error)) throw mine.error ?? theirs.error;
  for (const row of mine.data ?? []) iFollow.add(row.followee_id);
  for (const row of theirs.data ?? []) followsMe.add(row.follower_id);
  return { iFollow, followsMe };
}

async function withRelationships(
  supabase: SupabaseClient,
  viewerId: string | null,
  people: PersonBasics[],
  strict = false,
): Promise<Person[]> {
  const { iFollow, followsMe } = await getRelationships(
    supabase,
    viewerId,
    people.map((p) => p.id),
    strict,
  );
  return people.map((p) => ({ ...p, iFollow: iFollow.has(p.id), followsMe: followsMe.has(p.id) }));
}

/** Who follows `profileId` (followers) or who `profileId` follows (following). Newest first. */
export async function getFollowList(
  supabase: SupabaseClient,
  profileId: string,
  kind: "followers" | "following",
  viewerId: string | null,
): Promise<Person[]> {
  // followers: rows where they're followed; join to the follower's profile.
  // following: rows where they're the follower; join to the followee's profile.
  const { data } =
    kind === "followers"
      ? await supabase
          .from("follows")
          .select(`person:profiles!follows_follower_id_fkey(${PERSON_COLUMNS}, is_developer)`)
          .eq("followee_id", profileId)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT)
      : await supabase
          .from("follows")
          .select(`person:profiles!follows_followee_id_fkey(${PERSON_COLUMNS}, is_developer)`)
          .eq("follower_id", profileId)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT);

  const people = (data ?? []).flatMap((row) => {
    const person = one<PersonBasics>(row.person);
    return person ? [person] : [];
  });
  return withRelationships(supabase, viewerId, people);
}

/** Follower and following counts for one profile. */
export async function getFollowCounts(supabase: SupabaseClient, profileId: string) {
  const [followers, following] = await Promise.all([
    supabase.from("follows").select("*", { count: "exact", head: true }).eq("followee_id", profileId),
    supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", profileId),
  ]);
  if (followers.error || following.error) throw followers.error ?? following.error;
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

/**
 * Find people by username or display name. Usernames that start with what you
 * typed come first, like on Instagram.
 */
export async function searchProfiles(
  supabase: SupabaseClient,
  query: string,
  viewerId: string | null,
  /** Throw when the search fails, instead of finding nobody. */
  { orThrow = false } = {},
): Promise<Person[]> {
  // Drop "@" and any characters that have special meaning in the search filter.
  const term = query.trim().replace(/^@/, "").replace(/[^\p{L}\p{N} _'-]/gu, "").slice(0, 50);
  if (!term) return [];

  const { data, error } = await supabase
    .from("profiles")
    .select(PERSON_COLUMNS)
    .or(`username.ilike.*${term}*,display_name.ilike.*${term}*`)
    .order("username")
    .limit(25);
  if (error && orThrow) throw error;

  const lower = term.toLowerCase();
  const score = (p: PersonBasics) =>
    p.username === lower ? 0 : p.username.startsWith(lower) ? 1 : p.display_name?.toLowerCase().startsWith(lower) ? 2 : 3;
  const people = ((data ?? []) as PersonBasics[]).sort((a, b) => score(a) - score(b));
  return withRelationships(supabase, viewerId, people);
}

/**
 * Who to follow on Explore: people who ranked the most plates in the last
 * week, with "N plates this week" as their detail line. Leaves out the viewer,
 * people they already follow and accounts still on a placeholder username.
 * Tops up with the newest members ("New on Slopkins") when fewer than
 * `limit` were active.
 */
export async function getActiveProfiles(
  supabase: SupabaseClient,
  viewerId: string | null,
  limit = 5,
): Promise<Person[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  // Who you follow (to leave out) and who follows you (for "Follows you"), up
  // front and alongside the plates, instead of a getRelationships call at the end.
  // People you blocked are left out too.
  const noRows = Promise.resolve({ data: [] as { followee_id: string; follower_id: string; blocked_id: string }[] });
  const [ranked, followed, followers, blocked] = await Promise.all([
    // meals!inner drops plates on deleted meals (meals RLS).
    supabase.from("plate_rankings").select("user_id, meals!inner(id)").gte("created_at", since),
    viewerId ? supabase.from("follows").select("followee_id").eq("follower_id", viewerId) : noRows,
    viewerId ? supabase.from("follows").select("follower_id").eq("followee_id", viewerId) : noRows,
    viewerId ? supabase.from("user_blocks").select("blocked_id").eq("blocker_id", viewerId) : noRows,
  ]);
  const followsMe = new Set<string>((followers.data ?? []).map((row) => row.follower_id));

  const skip = new Set<string>((followed.data ?? []).map((row) => row.followee_id));
  for (const { blocked_id } of blocked.data ?? []) skip.add(blocked_id);
  if (viewerId) skip.add(viewerId);

  const plates = new Map<string, number>();
  for (const { user_id } of ranked.data ?? []) {
    if (!skip.has(user_id)) plates.set(user_id, (plates.get(user_id) ?? 0) + 1);
  }
  // A few extra, since some may turn out to be placeholder accounts.
  const topIds = [...plates.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit * 2)
    .map(([id]) => id);
  const { data: active } = topIds.length
    ? await supabase.from("profiles").select(PERSON_COLUMNS).in("id", topIds)
    : { data: [] };

  const usable = (p: PersonBasics) => !skip.has(p.id) && !isPlaceholderUsername(p.username);
  const picked: PersonBasics[] = ((active ?? []) as PersonBasics[])
    .filter(usable)
    .sort((a, b) => (plates.get(b.id) ?? 0) - (plates.get(a.id) ?? 0))
    .slice(0, limit);
  // Short on active people: fill with the newest members you don't follow yet.
  // Filtered in the query, so this only comes up empty when there's truly no one left.
  if (picked.length < limit) {
    const exclude = [...skip, ...picked.map((p) => p.id)];
    let newest = supabase
      .from("profiles")
      .select(PERSON_COLUMNS)
      .not("username", "like", "user\\_%")
      .order("created_at", { ascending: false })
      .limit(limit - picked.length + 5);
    if (exclude.length) newest = newest.not("id", "in", `(${exclude.join(",")})`);
    const { data } = await newest;
    picked.push(...((data ?? []) as PersonBasics[]).filter(usable).slice(0, limit - picked.length));
  }

  return picked.map((p) => {
    const n = plates.get(p.id);
    return {
      ...p,
      iFollow: false, // people you follow were left out above
      followsMe: followsMe.has(p.id),
      detail: !n ? "New on Slopkins" : n === 1 ? "1 plate this week" : `${n} plates this week`,
    };
  });
}

/** One person's place on the leaderboard. */
export type LeaderboardEntry = PersonBasics & { plates: number };

/**
 * Who ranked the most plates, all time, from get_plate_leaderboard. Ties go to whoever got there
 * first. Deleted meals don't count, and accounts still on a placeholder
 * username are left out. Null if the call fails (e.g. the migration isn't on
 * this database yet), so the page can leave the section out.
 */
export async function getLeaderboard(
  supabase: SupabaseClient,
  limit = 5,
): Promise<LeaderboardEntry[] | null> {
  const { data, error } = await supabase.rpc("get_plate_leaderboard", { p_limit: limit });
  if (error) {
    console.error("get_plate_leaderboard failed", error);
    return null;
  }
  return (data ?? []) as LeaderboardEntry[];
}

/**
 * People to suggest while typing a name after @, or when tagging friends:
 * people you follow first, then anyone else who matches. With nothing typed,
 * just people you follow.
 */
export async function suggestPeople(supabase: SupabaseClient, viewerId: string, typed: string, limit = 6): Promise<PersonBasics[]> {
  const q = typed.trim().replace(/^@/, "").slice(0, 20);
  const people = q
    ? (await searchProfiles(supabase, q, viewerId)).sort((a, b) => Number(b.iFollow) - Number(a.iFollow))
    : await getFollowList(supabase, viewerId, "following", viewerId);
  return people
    .filter((person) => person.id !== viewerId)
    .slice(0, limit)
    .map(({ id, username, display_name, avatar_url }) => ({ id, username, display_name, avatar_url }));
}
