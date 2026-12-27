import type { ApiSavedDish } from "@slopkins/core/api/types";
import { isDishList, saveDish } from "@/features/ranking/save-meal";
import { apiError, asUser, fail, privateJson, readJson } from "@/lib/api";

// POST /api/v1/saved-dishes: add a dish on a menu to Want to try or Favorites.
// Removing one goes straight to Supabase.
export async function POST(request: Request) {
  return asUser(request, async ({ supabase, userId }) => {
    const body = await readJson(request);
    if (
      !body || !isDishList(body.list) || typeof body.hallSlug !== "string" || typeof body.menuTypeSlug !== "string" ||
      typeof body.foodId !== "number" || (body.date !== undefined && typeof body.date !== "string")
    ) {
      return apiError(fail("bad_request", "Couldn't read that dish."));
    }
    const result = await saveDish({ supabase, userId }, body.list, {
      hallSlug: body.hallSlug, menuTypeSlug: body.menuTypeSlug, foodId: body.foodId, date: body.date,
    });
    return "error" in result ? apiError(result) : privateJson(result satisfies ApiSavedDish, 201);
  });
}
