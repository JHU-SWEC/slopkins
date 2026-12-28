import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { fail, type Failure } from "@/lib/api";
import { emailReport } from "./report-email";
import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportTarget } from "@slopkins/core/safety/reasons";
import { isStorableText } from "@slopkins/core/text";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/**
 * Reports a post, comment or profile and emails the team about new ones. The
 * website's Server Action and /api/v1/reports both call this. Returns null
 * when it worked.
 */
export async function reportContent(
  { supabase, userId }: { supabase: SupabaseClient; userId: string },
  target: ReportTarget,
  reason: string,
  details: string,
): Promise<Failure | null> {
  if (!REPORT_REASONS.some((r) => r.value === reason)) return fail("bad_request", "Pick a reason.");
  const note = details.trim();
  if (note.length > MAX_REPORT_DETAILS) return fail("bad_request", `Keep it under ${MAX_REPORT_DETAILS} characters.`);
  if (!isStorableText(note)) return fail("bad_request", "Your details have a character that can't be saved. Remove it and try again.");
  const valid =
    target.kind === "profile" ? UUID.test(target.id) : (target.kind === "post" || target.kind === "comment") && isId(target.id);
  if (!valid) return fail("not_found", "That couldn't be found.");

  const { data, error } = await supabase.rpc("report_content", {
    p_reason: reason,
    p_details: note || undefined,
    p_meal_id: target.kind === "post" ? target.id : undefined,
    p_comment_id: target.kind === "comment" ? target.id : undefined,
    p_profile_id: target.kind === "profile" ? target.id : undefined,
  });
  if (error) {
    // The database's own messages are written for people (see report_content).
    if (error.code === "54000") return fail("too_many", error.message);
    if (error.code === "22023") return fail("bad_request", error.message);
    // report_content's "Log in first.", or PostgREST refusing a token that
    // expired or was signed out since the route checked it.
    if (isLoginRefused(error)) return fail("unauthorized", "Log in again.");
    return fail("failed", "Couldn't send your report. Please try again.");
  }

  const report = data?.[0];
  if (report?.is_new) {
    // After the response, so a slow email never holds up the menu.
    after(() =>
      emailReport({ id: report.report_id, target, reason, details: note || null, reporterId: userId }).catch((e) =>
        console.error("[safety] report email failed", e),
      ),
    );
  }
  return null;
}

const isLoginRefused = (error: { code?: string }) => ["42501", "PGRST301", "PGRST303"].includes(error.code ?? "");
