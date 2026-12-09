"use server";

// Blocking people and reporting posts, comments and profiles. The database
// does the real work (block_user, report_content, and the policies that hide
// content across a block); these check the input and refresh the page.
import { after } from "next/server";
import { refresh } from "next/cache";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { emailReport } from "./report-email";
import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportTarget } from "./shared";

export type SafetyResult = { error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

export async function blockUserAction(targetId: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  if (!UUID.test(targetId)) return { error: "That account couldn't be found." };
  if (targetId === user.id) return { error: "You can't block yourself." };

  const { error } = await supabase.rpc("block_user", { p_user: targetId });
  if (error) return { error: "Couldn't block. Please try again." };
  refresh();
  return {};
}

export async function unblockUserAction(targetId: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  if (!UUID.test(targetId)) return { error: "That account couldn't be found." };

  const { error } = await supabase.rpc("unblock_user", { p_user: targetId });
  if (error) return { error: "Couldn't unblock. Please try again." };
  refresh();
  return {};
}

export async function reportAction(target: ReportTarget, reason: string, details: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to report." };
  if (!REPORT_REASONS.some((r) => r.value === reason)) return { error: "Pick a reason." };
  const note = details.trim();
  if (note.length > MAX_REPORT_DETAILS) return { error: `Keep it under ${MAX_REPORT_DETAILS} characters.` };
  const valid =
    target.kind === "profile" ? UUID.test(target.id) : (target.kind === "post" || target.kind === "comment") && isId(target.id);
  if (!valid) return { error: "That couldn't be found." };

  const { data, error } = await supabase.rpc("report_content", {
    p_reason: reason,
    p_details: note || undefined,
    p_meal_id: target.kind === "post" ? target.id : undefined,
    p_comment_id: target.kind === "comment" ? target.id : undefined,
    p_profile_id: target.kind === "profile" ? target.id : undefined,
  });
  if (error) {
    // The database's own messages are written for people (see report_content).
    if (error.code === "22023" || error.code === "54000") return { error: error.message };
    return { error: "Couldn't send your report. Please try again." };
  }

  const report = data?.[0];
  if (report?.is_new) {
    // After the response, so a slow email never holds up the menu.
    after(() =>
      emailReport({ id: report.report_id, target, reason, details: note || null, reporterId: user.id }).catch((e) =>
        console.error("[safety] report email failed", e),
      ),
    );
  }
  refresh();
  return {};
}
