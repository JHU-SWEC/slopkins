import { getActivityBadge } from "@/features/auth-social/activity/pages";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request) {
  return listRoute(request, async ({ supabase, userId }) =>
    userId ? getActivityBadge(supabase, userId) : { viewer: null });
}
