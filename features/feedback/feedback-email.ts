import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Emails each note to the team's inbox, using the same Resend account and
// sender as safety reports. FEEDBACK_EMAIL overrides the address (the repo is
// public, so never hardcode a personal one). Without Resend (e.g. on
// localhost) the note is still saved in the feedback table; only the email is
// skipped.
const TEAM_EMAIL = process.env.FEEDBACK_EMAIL || "jhuswec@gmail.com";

export async function emailFeedback(feedback: { id: number; body: string; page: string; userId: string | null }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.FRIEND_INVITE_FROM;
  if (!apiKey || !from || !process.env.SUPABASE_SECRET_KEY) {
    console.warn("[feedback] saved, but email isn't set up here (RESEND_API_KEY, FRIEND_INVITE_FROM)");
    return;
  }

  let sender = "someone signed out";
  if (feedback.userId) {
    const { data } = await createAdminClient().from("profiles").select("username").eq("id", feedback.userId).maybeSingle();
    sender = data ? `@${data.username}` : "unknown";
  }

  const text = [
    feedback.body,
    "",
    "—",
    `From: ${sender}`,
    feedback.page ? `Page: ${feedback.page}` : null,
    `Feedback #${feedback.id} in the feedback table.`,
  ]
    .filter((line) => line !== null)
    .join("\n");
  const preview = feedback.body.replace(/\s+/g, " ").slice(0, 60);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `feedback/${feedback.id}` },
    body: JSON.stringify({ from, to: [TEAM_EMAIL], subject: `Slopkins feedback from ${sender}: ${preview}`, text }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!response?.ok) console.error("[feedback] couldn't email feedback", feedback.id, response?.status);
}
