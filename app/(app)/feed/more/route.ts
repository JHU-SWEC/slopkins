import { connection } from "next/server";
import { getPostPage } from "@slopkins/core/feed/pages";
import { paginationErrorResponse, paginationResponse } from "@/lib/pagination";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function GET(request: Request) {
  await connection();
  try {
    const supabase = await createClient();
    const { data: { user } } = await getSignedInUser(supabase);
    if (!user) return paginationResponse({ error: "Sign in to load your feed." }, 401);
    return paginationResponse(await getPostPage(supabase, user.id, null,
      new URL(request.url).searchParams.get("cursor") ?? ""));
  } catch (error) {
    return paginationErrorResponse(error);
  }
}
