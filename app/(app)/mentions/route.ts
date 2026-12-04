import { NextResponse, type NextRequest } from "next/server";
import { getFollowList, searchProfiles } from "@/features/auth-social/social/queries";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

const MAX = 6;

// GET /mentions?q=<what follows the @>
// Suggestions for an @mention in the comment box: people you follow first,
// then anyone else whose name matches. With no q, just people you follow.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return NextResponse.json({ error: "Log in to mention people" }, { status: 401 });

  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 20);
  const people = q
    ? (await searchProfiles(supabase, q, user.id)).sort((a, b) => Number(b.iFollow) - Number(a.iFollow))
    : await getFollowList(supabase, user.id, "following", user.id);

  const suggestions = people
    .filter((person) => person.id !== user.id)
    .slice(0, MAX)
    .map(({ id, username, display_name, avatar_url }) => ({ id, username, display_name, avatar_url }));
  // Short browser cache, so backspacing over a name doesn't ask again.
  return NextResponse.json(suggestions, { headers: { "Cache-Control": "private, max-age=60" } });
}
