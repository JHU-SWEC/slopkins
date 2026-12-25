import { getOlderActivity } from "@slopkins/core/activity/social";
import { PaginationError } from "@slopkins/core/pagination";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request) {
  return listRoute(request, ({ supabase, userId, query }) => {
    if (!userId) throw new PaginationError(401, "Sign in to load notifications.");
    return getOlderActivity(supabase, userId, query.get("cursor") ?? "");
  });
}
