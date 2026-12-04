import { connection } from "next/server";
import { getBasicProfile } from "@/features/auth-social/profile/queries";
import { getFollowPage } from "@/features/auth-social/social/queries";
import { getBookmarkPage, getRankingPage } from "@/features/ranking/pages";
import { isCalendarDate } from "@/lib/page-cursor";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  await connection();
  try {
    const supabase = await createClient();
    const { username } = await params;
    const [{ data: { user } }, profile] = await Promise.all([
      getSignedInUser(supabase), getBasicProfile(supabase, { username }),
    ]);
    if (!profile) return paginationResponse({ error: "Profile not found." }, 404);
    const query = new URL(request.url).searchParams;
    const date = query.get("day");
    const windowEnd = query.get("window");
    const order = query.get("order");
    const cursor = query.get("cursor") ?? undefined;
    const edges = query.get("edges");
    if (edges === "followers" || edges === "following") {
      return paginationResponse(await getFollowPage(supabase, profile.id, edges, user?.id ?? null, cursor ?? ""));
    }
    const bookmarks = query.get("bookmarks");
    if (bookmarks === "dishes" || bookmarks === "plates") {
      return paginationResponse(await getBookmarkPage(supabase, profile.id, user?.id ?? null, bookmarks, cursor ?? ""));
    }
    if (date !== null) {
      if (!windowEnd || !isCalendarDate(date) || !isCalendarDate(windowEnd)) {
        return paginationResponse({ error: "Invalid dining date." }, 400);
      }
      return paginationResponse(await getRankingPage(supabase, profile.id, user?.id ?? null, "best", cursor,
        { date, windowEnd }));
    }
    if (order !== "best" && order !== "worst") return paginationResponse({ error: "Invalid ranking order." }, 400);
    return paginationResponse(await getRankingPage(supabase, profile.id, user?.id ?? null, order, cursor ?? ""));
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
