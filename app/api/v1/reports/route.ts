import type { ApiReport } from "@slopkins/core/api/types";
import { reportContent } from "@/features/auth-social/safety/report";
import { apiError, asUser, fail, privateJson, readJson } from "@/lib/api";

// POST /api/v1/reports: report a post, comment or profile. It goes through the
// server so the team gets the email.
export async function POST(request: Request) {
  return asUser(request, async ({ supabase, userId }) => {
    const body = (await readJson(request)) as Partial<ApiReport> | null;
    if (
      !body || typeof body.target !== "object" || body.target === null || typeof body.reason !== "string" ||
      (body.details !== undefined && typeof body.details !== "string")
    ) {
      return apiError(fail("bad_request", "Couldn't read that report."));
    }
    const failure = await reportContent({ supabase, userId }, body.target, body.reason, body.details ?? "");
    return failure ? apiError(failure) : privateJson({ ok: true }, 201);
  });
}
