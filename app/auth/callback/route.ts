import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DELETE_ACCOUNT_COOKIE, DELETE_ACCOUNT_PAGE } from "@/features/auth-social/delete-account/shared";

// Step 2 of "Continue with Google": Google sends the user back here with a
// one-time `code`. Supabase trades it for a session (the login cookie), then
// we send the user to the feed. The proxy (lib/supabase/proxy.ts) sends a new
// account to /welcome first, to pick a username.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Signing in again to delete the account goes back to that page.
      const deleting = request.cookies.has(DELETE_ACCOUNT_COOKIE);
      return NextResponse.redirect(new URL(deleting ? DELETE_ACCOUNT_PAGE : "/feed", origin));
    }
  }

  // No code means the user hit Cancel on Google's screen, or something failed.
  return NextResponse.redirect(new URL("/auth/error", origin));
}
