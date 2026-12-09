import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** Whether you blocked this person (you can only ever see your own blocks). */
export async function didIBlock(supabase: SupabaseClient, viewerId: string | null, targetId: string): Promise<boolean> {
  if (!viewerId || viewerId === targetId) return false;
  const { data } = await (supabase as SupabaseClient<Database>)
    .from("user_blocks")
    .select("blocked_id")
    .eq("blocker_id", viewerId)
    .eq("blocked_id", targetId)
    .maybeSingle();
  return Boolean(data);
}
