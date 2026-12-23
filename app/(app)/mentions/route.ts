import { NextResponse, type NextRequest } from "next/server";
import { suggestPeople } from "@/features/auth-social/social/queries";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// GET /mentions?q=<what follows the @>
// Suggestions for an @mention in the comment box: people you follow first,
// then anyone else whose name matches. With no q, just people you follow.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return NextResponse.json({ error: "Log in to mention people" }, { status: 401 });

  const suggestions = await suggestPeople(supabase, user.id, request.nextUrl.searchParams.get("q") ?? "");
  // Short browser cache, so backspacing over a name doesn't ask again.
  return NextResponse.json(suggestions, { headers: { "Cache-Control": "private, max-age=60" } });
}
