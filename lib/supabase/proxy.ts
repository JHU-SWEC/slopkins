import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  USERNAME_CHOSEN_COOKIE,
  USERNAME_CHOSEN_COOKIE_OPTIONS,
} from "@/features/auth-social/profile/shared";
import { INVITE_PROMPT_COOKIE, REFERRAL_COOKIE } from "@/features/auth-social/invites/shared";
import { validReferralCode } from "@slopkins/core/invites/code";
import { getOnboardingProfile, giveDefaultUsername, hasChosenUsername } from "@slopkins/core/profile/onboarding";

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

  // New accounts get a username made from their name on their first visit.
  if (userId && needsUsernameCheck(request, userId)) {
    const { data: profile, error } = await getOnboardingProfile(supabase, userId);
    let named = !error && hasChosenUsername(profile);
    let justNamed = false;
    if (!error && profile && !named) {
      const referral = request.cookies.get(REFERRAL_COOKIE)?.value;
      ({ named, justNamed } = await giveDefaultUsername(
        supabase,
        { id: userId, email: data.claims.email, user_metadata: data.claims.user_metadata },
        validReferralCode(referral) ? referral : null,
      ));
    }
    // If naming failed, try again on the next request. The app still works,
    // but others can't see the account until it has a name.
    if (named) {
      const newCookies = [USERNAME_CHOSEN_COOKIE];
      // First time in: the feed opens with the invite prompt.
      if (justNamed) newCookies.push(INVITE_PROMPT_COOKIE);
      // Set them on this request too, so the page it renders sees them.
      const refreshed = response.cookies.getAll();
      newCookies.forEach((name) => request.cookies.set(name, userId));
      if (justNamed) request.cookies.delete(REFERRAL_COOKIE);
      response = NextResponse.next({ request });
      refreshed.forEach((cookie) => response.cookies.set(cookie));
      newCookies.forEach((name) => response.cookies.set(name, userId, USERNAME_CHOSEN_COOKIE_OPTIONS));
      if (justNamed) response.cookies.delete(REFERRAL_COOKIE); // credited
    }
  }

  return response;
}

// Pages that don't need the username: sign-in, the Google return trip (its
// session cookie isn't set yet), the privacy policy and the terms.
const OPEN_WITHOUT_USERNAME = /^\/(?:$|login(?:\/|$)|auth\/|privacy(?:\/|$)|terms(?:\/|$)|account-deleted$)/;

function needsUsernameCheck(request: NextRequest, userId: string) {
  if (OPEN_WITHOUT_USERNAME.test(request.nextUrl.pathname)) return false;
  // The cookie holds the id of whoever picked a username in this browser, so
  // switching accounts checks again.
  return request.cookies.get(USERNAME_CHOSEN_COOKIE)?.value !== userId;
}
