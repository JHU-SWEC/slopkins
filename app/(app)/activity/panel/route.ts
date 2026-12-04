import { connection } from "next/server";
import { acknowledgeActivity, getActivityVisit } from "@/features/auth-social/activity/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// Keep the read-and-acknowledge contract for older desktop browser tabs.
export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    if (!user) return paginationResponse({ signedIn: false });
    const { state, social, favorites, eligible, now } = await getActivityVisit(supabase, user.id, true);
    if (!social && favorites.status === "unavailable") {
      return paginationResponse({ error: "Couldn't load notifications." }, 503);
    }
    await acknowledgeActivity(supabase, eligible);
    return paginationResponse({
      signedIn: true,
      items: [...(social?.items ?? []), ...favorites.items]
        .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key)).slice(0, 60),
      now,
      lastSeen: state.social,
    });
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
