import { reportRawMeat } from "@/features/dining/raw-meat/report";
import { apiError, asUser, fail, privateJson, readJson } from "@/lib/api";

// POST /api/v1/raw-meat-reports: report a dish on today's menu. Undoing it goes
// straight to Supabase.
export async function POST(request: Request) {
  return asUser(request, async ({ userId }) => {
    const body = await readJson(request);
    if (!body || typeof body.hallSlug !== "string" || typeof body.menuTypeSlug !== "string" || typeof body.foodId !== "number") {
      return apiError(fail("bad_request", "Couldn't read that report."));
    }
    const failure = await reportRawMeat(userId, {
      hallSlug: body.hallSlug, menuTypeSlug: body.menuTypeSlug, foodId: body.foodId,
    });
    return failure ? apiError(failure) : privateJson({ ok: true }, 201);
  });
}
