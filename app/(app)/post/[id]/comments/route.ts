import { getCommentsPage } from "@slopkins/core/feed/pages";
import { isBigintId } from "@slopkins/core/page-cursor";
import { PaginationError } from "@slopkins/core/pagination";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request, { params }: RouteContext<"/post/[id]/comments">) {
  return listRoute(request, async ({ supabase, userId, query }) => {
    const { id } = await params;
    const parent = query.get("parent") ?? undefined;
    const cursor = query.get("cursor") ?? undefined;
    if (!isBigintId(id) || (parent !== undefined && !isBigintId(parent))) {
      throw new PaginationError(400, "Invalid comment thread.");
    }
    if (!userId) throw new PaginationError(401, "Log in to view comments.");
    // "first": the start of one reply thread.
    return getCommentsPage(supabase, id, userId, cursor === "first" && parent ? undefined : cursor, parent);
  });
}
