import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person } from "../social/queries";

/** Whether you blocked this person (you can only ever see your own blocks). */
export async function didIBlock(supabase: SupabaseClient, viewerId: string | null, targetId: string): Promise<boolean> {
  if (!viewerId || viewerId === targetId) return false;
  const { data } = await supabase
    .from("user_blocks")
    .select("blocked_id")
    .eq("blocker_id", viewerId)
    .eq("blocked_id", targetId)
    .maybeSingle();
  return Boolean(data);
}

export type BlockedPerson = Pick<Person, "id" | "username" | "display_name" | "avatar_url">;

/** Everyone you've blocked, newest first. */
export async function getBlockedPeople(supabase: SupabaseClient, viewerId: string): Promise<BlockedPerson[]> {
  const { data, error } = await supabase
    .from("user_blocks")
    .select("person:profiles!user_blocks_blocked_id_fkey(id, username, display_name, avatar_url)")
    .eq("blocker_id", viewerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as { person: BlockedPerson | null }[]).flatMap(({ person }) => person ?? []);
}
