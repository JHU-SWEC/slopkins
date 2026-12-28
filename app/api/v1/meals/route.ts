import { SENTIMENT_ORDER } from "@slopkins/core/ranking/insertion";
import type { ApiSaveMeal, ApiSavedMeal } from "@slopkins/core/api/types";
import { logAndRankMeal } from "@/features/ranking/save-meal";
import { apiError, asUser, fail, privateJson, readJson } from "@/lib/api";

const isText = (value: unknown) => value === undefined || value === null || typeof value === "string";
const isObject = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);

/** Checks the shape only. logAndRankMeal checks what the values mean. */
function isSaveMeal(body: Record<string, unknown> | null): body is ApiSaveMeal & Record<string, unknown> {
  return (
    !!body &&
    [body.clientId, body.hallSlug, body.menuTypeSlug, body.serviceDate].every((value) => typeof value === "string") &&
    Array.isArray(body.foodIds) &&
    (body.dishSources === undefined ||
      (isObject(body.dishSources) && Object.values(body.dishSources as object).every((source) => source === null || isObject(source)))) &&
    [body.photoPath, body.caption, body.customTitle].every(isText) &&
    (body.tagged === undefined || Array.isArray(body.tagged)) &&
    SENTIMENT_ORDER.includes(body.sentiment as ApiSaveMeal["sentiment"]) &&
    // Both must be sent, even when null: leaving one out is a bug, not "the end of the list".
    [body.above, body.below].every((value) => value === null || typeof value === "number")
  );
}

/** Up to 50 dishes with their stations, a 500-character caption and 10 tags fit in well under this. */
const MAX_MEAL_BYTES = 32 * 1024;

// POST /api/v1/meals: log and rank a meal in one step. Safe to send again with
// the same clientId when the reply was lost.
export async function POST(request: Request) {
  return asUser(request, async ({ supabase, userId }) => {
    const body = await readJson(request, MAX_MEAL_BYTES);
    if (!isSaveMeal(body)) return apiError(fail("bad_request", "Couldn't read that meal."));
    const result = await logAndRankMeal({ supabase, userId }, {
      clientId: body.clientId,
      hallSlug: body.hallSlug,
      menuTypeSlug: body.menuTypeSlug,
      serviceDate: body.serviceDate,
      foodIds: body.foodIds,
      dishSources: body.dishSources,
      photoPath: body.photoPath,
      caption: body.caption,
      customTitle: body.customTitle,
      tagged: body.tagged,
      sentiment: body.sentiment,
      place: { above: body.above, below: body.below },
    });
    return "error" in result ? apiError(result) : privateJson(result satisfies ApiSavedMeal, 201);
  });
}
