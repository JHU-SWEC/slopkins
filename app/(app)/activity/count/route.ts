import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { countNewActivity } from "@/features/auth-social/activity/queries";
import { ACTIVITY_SEEN_COOKIE } from "@/features/auth-social/activity/shared";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// GET /activity/count: how many notifications came in since you last opened
// Activity (the activity_seen_at cookie), for the badge on the bell. Unlike
// /activity/panel it doesn't mark anything seen.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return NextResponse.json({ count: 0 }, { headers });

  const lastSeen = (await cookies()).get(ACTIVITY_SEEN_COOKIE)?.value ?? null;
  try {
    return NextResponse.json({ count: await countNewActivity(supabase, user.id, lastSeen) }, { headers });
  } catch (error) {
    console.warn("[activity count]", (error as Error).message);
    return NextResponse.json({ error: "Couldn't count notifications" }, { status: 502, headers });
  }
}
