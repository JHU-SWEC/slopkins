import { connection } from "next/server";
import type { ApiFavorites } from "@slopkins/core/api/types";
import { getFavoritesOnMenu } from "@/features/auth-social/activity/pages";
import { asUser, privateJson } from "@/lib/api";

// GET /api/v1/activity/favorites: your favorites on today's menus. The rest of
// the notifications come straight from Supabase.
export async function GET(request: Request) {
  await connection();
  return asUser(request, async ({ supabase, userId }) =>
    privateJson((await getFavoritesOnMenu(supabase, userId)) satisfies ApiFavorites));
}
