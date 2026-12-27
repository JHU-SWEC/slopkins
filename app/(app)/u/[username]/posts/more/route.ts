import { getPostPage } from "@slopkins/core/feed/pages";
import { PaginationError } from "@slopkins/core/pagination";
import { getBasicProfile } from "@slopkins/core/profile/queries";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request, { params }: RouteContext<"/u/[username]/posts/more">) {
  return listRoute(request, async ({ supabase, userId, query }) => {
    const profile = await getBasicProfile(supabase, { username: (await params).username });
    if (!profile) throw new PaginationError(404, "Profile not found.");
    return getPostPage(supabase, userId, profile.id, query.get("cursor") ?? "");
  });
}
