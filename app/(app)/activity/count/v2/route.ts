import { connection } from "next/server";
import { getActivityBadge } from "@/features/auth-social/activity/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    return paginationResponse(user ? await getActivityBadge(supabase, user.id) : { viewer: null });
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
