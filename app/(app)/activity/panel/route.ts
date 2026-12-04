import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getActivity, markActivitySeenNow } from "@/features/auth-social/activity/queries";
import { ACTIVITY_SEEN_COOKIE } from "@/features/auth-social/activity/shared";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// GET /activity/panel: the notifications for the laptop slide-out panel
// (phones open the full /activity page). Like opening that page, it also
// marks them seen, and returns when you'd last seen them before this so the
// panel can still highlight what's new.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return NextResponse.json({ signedIn: false });

  const legacyCookie = (await cookies()).get(ACTIVITY_SEEN_COOKIE)?.value ?? null;
  const [{ items, now }, lastSeen] = await Promise.all([
    getActivity(supabase, user.id),
    markActivitySeenNow(supabase, legacyCookie),
  ]);

  return NextResponse.json(
    { signedIn: true, items, now, lastSeen },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
