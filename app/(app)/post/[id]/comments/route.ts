import { getCommentsPage } from "@slopkins/core/feed/pages";
import { isBigintId } from "@slopkins/core/page-cursor";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: RouteContext<"/post/[id]/comments">) {
  try {
    const { id } = await params;
    const query = new URL(request.url).searchParams;
    const parent = query.get("parent");
    const cursor = query.get("cursor");
    if (!isBigintId(id) || (parent !== null && !isBigintId(parent))) {
      return paginationResponse({ error: "Invalid comment thread." }, 400);
    }
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    if (!user) return paginationResponse({ error: "Log in to view comments." }, 401);
    const page = await getCommentsPage(supabase, id, user.id, cursor === "first" && parent ? undefined : cursor ?? undefined, parent ?? undefined);
    return paginationResponse(page);
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
