"use server";

import { after } from "next/server";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { emailFeedback } from "./feedback-email";
import { MAX_FEEDBACK } from "./shared";

/** Saves a note from "Send feedback" (signed in or not) and emails it to the team. */
export async function sendFeedbackAction(body: string, page: string): Promise<{ error?: string }> {
  const note = body.trim();
  if (!note) return { error: "Write something first." };
  if (note.length > MAX_FEEDBACK) return { error: `Keep it under ${MAX_FEEDBACK} characters.` };

  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  const { data: id, error } = await supabase.rpc("send_feedback", { p_body: note, p_page: page.slice(0, 200) });
  if (error) {
    // The database's own messages are written for people (see send_feedback).
    if (error.code === "22023" || error.code === "54000") return { error: error.message };
    return { error: "Couldn't send it. Please try again." };
  }

  // After the response, so a slow email never holds up the dialog.
  after(() =>
    emailFeedback({ id, body: note, page, userId: user?.id ?? null }).catch((e) =>
      console.error("[feedback] email failed", e),
    ),
  );
  return {};
}
