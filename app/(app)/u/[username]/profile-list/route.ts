import { isCalendarDate } from "@slopkins/core/page-cursor";
import { PaginationError } from "@slopkins/core/pagination";
import { getBasicProfile } from "@slopkins/core/profile/queries";
import { getBookmarkPage, getRankingPage } from "@slopkins/core/ranking/pages";
import { getFollowPage } from "@slopkins/core/social/queries";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request, { params }: RouteContext<"/u/[username]/profile-list">) {
  return listRoute(request, async ({ supabase, userId, query }) => {
    const profile = await getBasicProfile(supabase, { username: (await params).username });
    if (!profile) throw new PaginationError(404, "Profile not found.");
    const cursor = query.get("cursor");

    const edges = query.get("edges");
    if (edges === "followers" || edges === "following") {
      return getFollowPage(supabase, profile.id, edges, userId, cursor ?? "");
    }
    const bookmarks = query.get("bookmarks");
    if (bookmarks === "dishes" || bookmarks === "plates") {
      return getBookmarkPage(supabase, profile.id, userId, bookmarks, cursor ?? "");
    }
    const date = query.get("day");
    if (date !== null) {
      const windowEnd = query.get("window");
      if (!windowEnd || !isCalendarDate(date) || !isCalendarDate(windowEnd)) {
        throw new PaginationError(400, "Invalid dining date.");
      }
      return getRankingPage(supabase, profile.id, userId, "best", cursor ?? undefined, { date, windowEnd });
    }
    const order = query.get("order");
    if (order !== "best" && order !== "worst") throw new PaginationError(400, "Invalid ranking order.");
    return getRankingPage(supabase, profile.id, userId, order, cursor ?? "");
  });
}
