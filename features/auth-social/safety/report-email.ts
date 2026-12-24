import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getInviteAppUrl } from "../invites/shared";
import { reasonLabel, type ReportTarget } from "@slopkins/core/safety/reasons";

// Emails each new report to the team so nobody has to keep checking the
// table. Uses the same Resend account and sender as friend invites. Without
// them (e.g. on localhost) the report is still saved; only the email is skipped.
const TEAM_EMAIL = process.env.SAFETY_REPORTS_EMAIL || "jhuswec@gmail.com";

export async function emailReport(report: {
  id: number;
  target: ReportTarget;
  reason: string;
  details: string | null;
  reporterId: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.FRIEND_INVITE_FROM;
  if (!apiKey || !from || !process.env.SUPABASE_SECRET_KEY) {
    console.warn("[safety] report saved, but email isn't set up here (RESEND_API_KEY, FRIEND_INVITE_FROM)");
    return;
  }

  const admin = createAdminClient();
  const app = getInviteAppUrl() ?? "https://slopkins.vercel.app";
  const username = async (id: string) =>
    (await admin.from("profiles").select("username").eq("id", id).maybeSingle()).data?.username ?? "unknown";

  // What was reported, copied into the email in case it's deleted later.
  let what = "";
  let link = app;
  let content = "";
  if (report.target.kind === "post") {
    const { data } = await admin.from("meals").select("user_id, caption, photo_path").eq("id", report.target.id).maybeSingle();
    what = `Post #${report.target.id} by @${data ? await username(data.user_id) : "unknown"}`;
    link = `${app}/post/${report.target.id}`;
    content = [data?.caption && `Caption: ${data.caption}`, data?.photo_path && "Has a photo (see link)"].filter(Boolean).join("\n");
  } else if (report.target.kind === "comment") {
    const { data } = await admin.from("meal_comments").select("user_id, body, meal_id").eq("id", report.target.id).maybeSingle();
    what = `Comment #${report.target.id} by @${data ? await username(data.user_id) : "unknown"}`;
    if (data) link = `${app}/post/${data.meal_id}`;
    content = data ? `Comment: ${data.body}` : "";
  } else {
    const { data } = await admin.from("profiles").select("username, display_name, bio").eq("id", report.target.id).maybeSingle();
    what = `Profile @${data?.username ?? "unknown"}`;
    if (data) link = `${app}/u/${encodeURIComponent(data.username)}`;
    content = [data?.display_name && `Name: ${data.display_name}`, data?.bio && `Bio: ${data.bio}`].filter(Boolean).join("\n");
  }

  const text = [
    `New Slopkins report #${report.id}`,
    "",
    `What: ${what}`,
    `Reason: ${reasonLabel(report.reason)}`,
    report.details ? `Details: ${report.details}` : null,
    `Reported by: @${await username(report.reporterId)}`,
    `Link: ${link}`,
    content ? `\n${content}` : null,
    "",
    "The reporter no longer sees it; everyone else still does.",
    `To handle it, see features/auth-social/safety/README.md (report #${report.id} in the content_reports table).`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `report/${report.id}` },
    body: JSON.stringify({ from, to: [TEAM_EMAIL], subject: `Slopkins report: ${what} (${reasonLabel(report.reason)})`, text }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!response?.ok) console.error("[safety] couldn't email report", report.id, response?.status);
}
