import { connection } from "next/server";
import { getActivityVisit, makeActivityReceipt } from "@/features/auth-social/activity/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    if (!user) return paginationResponse({ signedIn: false });
    const { eligible, ...visit } = await getActivityVisit(supabase, user.id);
    return paginationResponse({ signedIn: true, visit: { ...visit, receipt: makeActivityReceipt(eligible) } });
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
