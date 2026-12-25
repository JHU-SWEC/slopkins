import { getActivityVisit, makeActivityReceipt } from "@/features/auth-social/activity/pages";
import { listRoute } from "@/lib/pagination";

export function GET(request: Request) {
  return listRoute(request, async ({ supabase, userId }) => {
    if (!userId) return { signedIn: false };
    const { eligible, ...visit } = await getActivityVisit(supabase, userId);
    return { signedIn: true, visit: { ...visit, receipt: makeActivityReceipt(eligible) } };
  });
}
