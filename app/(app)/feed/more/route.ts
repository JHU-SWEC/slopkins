import { getPostPage } from "@slopkins/core/feed/pages";
import { PaginationError } from "@slopkins/core/pagination";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request) {
  return listRoute(request, ({ supabase, userId, query }) => {
    if (!userId) throw new PaginationError(401, "Sign in to load your feed.");
    return getPostPage(supabase, userId, null, query.get("cursor") ?? "");
  });
}
