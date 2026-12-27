import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@slopkins/core/api/types";
import { readDishDetails } from "@/features/dining/dish-details";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

// GET /dining/<hall>/details?date=YYYY-MM-DD&food=<Nutrislice food id>
// The app has its own version of this at /api/v1/halls/[slug]/dishes/[foodId].
export async function GET(request: NextRequest, { params }: RouteContext<"/dining/[slug]/details">) {
  // Labels are for signed-in people, like the rest of the nutrition info.
  const { data } = await getSignedInUser(await createClient()).catch(() => ({ data: { user: null } }));
  if (!data.user) return NextResponse.json({ error: "Log in to see nutrition facts" }, { status: 401 });
  const { searchParams } = request.nextUrl;
  const details = await readDishDetails((await params).slug, searchParams.get("date"), searchParams.get("food"));
  if ("error" in details) return NextResponse.json({ error: details.error }, { status: API_ERRORS[details.code] });
  // The browser keeps it, so opening the same label again is instant.
  return NextResponse.json(details, { headers: { "Cache-Control": "private, max-age=3600" } });
}
