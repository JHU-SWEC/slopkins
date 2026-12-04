import { connection } from "next/server";
import { getBasicProfile } from "@/features/auth-social/profile/queries";
import { getPostPage } from "@/features/feed/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  await connection();
  try {
    const supabase = await createClient();
    const { username } = await params;
    const [{ data: { user } }, profile] = await Promise.all([
      getSignedInUser(supabase), getBasicProfile(supabase, { username }),
    ]);
    if (!profile) return paginationResponse({ error: "Profile not found." }, 404);
    return paginationResponse(await getPostPage(supabase, user?.id ?? null, profile.id,
      new URL(request.url).searchParams.get("cursor") ?? ""));
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
