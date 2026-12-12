import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_SEEN_COOKIE } from "@/features/auth-social/activity/shared";

// Step 2 of "Continue with Google": Google sends the user back here with a
// one-time `code`. Supabase trades it for a session (the login cookie), then
// we send the user to the feed. A new account gets its username there, from
// the proxy (lib/supabase/proxy.ts).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(new URL("/feed", origin));
      response.cookies.delete(ACTIVITY_SEEN_COOKIE);
      return response;
    }
  }

  // No code means the user hit Cancel on Google's screen, or something failed.
  return NextResponse.redirect(new URL("/auth/error", origin));
}
