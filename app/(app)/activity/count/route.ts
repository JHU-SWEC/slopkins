import { connection } from "next/server";
import { getActivityBadge } from "@/features/auth-social/activity/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// Older clients expect one count. Evaluate each source against its own watermark.
export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    if (!user) return paginationResponse({ count: 0 });
    const badge = await getActivityBadge(supabase, user.id);
    if (badge.social.count === null) return paginationResponse({ error: "Couldn't count notifications." }, 503);
    return paginationResponse({ count: badge.social.count + (badge.favorites.count ?? 0) });
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
