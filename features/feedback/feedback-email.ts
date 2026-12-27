import "server-only";
import { emailSender, sendEmail, TEAM_EMAIL } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Emails each note to the team's inbox (FEEDBACK_EMAIL overrides the address).
 * Without email set up (e.g. on localhost) the note is still saved in the
 * feedback table; only the email is skipped.
 */
export async function emailFeedback(feedback: { id: number; body: string; page: string; userId: string | null }) {
  if (!emailSender() || !process.env.SUPABASE_SECRET_KEY) {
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

  const response = await sendEmail({
    to: process.env.FEEDBACK_EMAIL || TEAM_EMAIL,
    subject: `Slopkins feedback from ${sender}: ${preview}`,
    text,
    key: `feedback/${feedback.id}`,
  });
  if (!response?.ok) console.error("[feedback] couldn't email feedback", feedback.id, response?.status);
}
