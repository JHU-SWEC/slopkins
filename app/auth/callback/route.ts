import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_SEEN_COOKIE } from "@/features/auth-social/activity/shared";
import { USERNAME_CHOSEN_COOKIE, USERNAME_CHOSEN_COOKIE_OPTIONS } from "@/features/auth-social/profile/shared";
import { getOnboardingProfile, hasChosenUsername } from "@/lib/supabase/onboarding";

// Step 2 of "Continue with Google": Google sends the user back here with a
// one-time `code`. Supabase trades it for a session (the login cookie),
// then we send the user to required profile setup or the feed.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && user) {
      const { data: profile, error: profileError } = await getOnboardingProfile(supabase, user.id);
      const ready = !profileError && hasChosenUsername(profile);
      const response = NextResponse.redirect(new URL(ready ? "/feed" : "/welcome", origin));
      response.cookies.delete(ACTIVITY_SEEN_COOKIE);
      if (ready) {
        response.cookies.set(USERNAME_CHOSEN_COOKIE, user.id, USERNAME_CHOSEN_COOKIE_OPTIONS);
      } else {
        response.cookies.delete(USERNAME_CHOSEN_COOKIE);
      }
      return response;
    }
  }

  // No code means the user hit Cancel on Google's screen, or something failed.
  return NextResponse.redirect(new URL("/auth/error", origin));
}
