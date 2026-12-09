import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  USERNAME_CHOSEN_COOKIE,
  USERNAME_CHOSEN_COOKIE_OPTIONS,
} from "@/features/auth-social/profile/shared";
import { getOnboardingProfile, hasChosenUsername } from "./onboarding";

// Refreshes the Supabase auth session on each request (only calls Supabase
// when the token is about to expire).
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // Supabase isn't configured yet: nothing to refresh.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Don't put code between createServerClient and getClaims(). It refreshes
  // an expiring session (setAll writes the new cookies) and checks the token
  // locally against Supabase's public key, instead of a call per request.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;

  // Require a saved username before entering the app.
  if (userId && needsUsernameCheck(request, userId)) {
    const { data: profile, error } = await getOnboardingProfile(supabase, userId);
    if (error || !hasChosenUsername(profile)) {
      const redirect = NextResponse.redirect(new URL("/welcome", request.url), 303);
      // Keep any refreshed login cookies.
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
    response.cookies.set(USERNAME_CHOSEN_COOKIE, userId, USERNAME_CHOSEN_COOKIE_OPTIONS);
  }

  return response;
}

// Pages that stay open without a username: sign-in, the Google return trip,
// /welcome itself, and the privacy policy.
const OPEN_WITHOUT_USERNAME = /^\/(?:$|login(?:\/|$)|auth\/|welcome(?:\/|$)|privacy(?:\/|$))/;

function needsUsernameCheck(request: NextRequest, userId: string) {
  if (OPEN_WITHOUT_USERNAME.test(request.nextUrl.pathname)) return false;
  // The cookie holds the id of whoever picked a username in this browser, so
  // switching accounts checks again.
  return request.cookies.get(USERNAME_CHOSEN_COOKIE)?.value !== userId;
}
