import "server-only";

/**
 * Sends one plain-text email through Resend. Each key is only ever sent once,
 * so a retry can't send it twice. Null when Resend couldn't be reached, or
 * email isn't set up here (check emailSender first).
 */
export async function sendEmail(email: { to: string; subject: string; text: string; key: string }): Promise<Response | null> {
  const sender = emailSender();
  if (!sender) return null;
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sender.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": email.key,
    },
    body: JSON.stringify({ from: sender.from, to: [email.to], subject: email.subject, text: email.text }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
}

/** The Resend account every email goes out from, or null when it isn't set up. */
export function emailSender() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.FRIEND_INVITE_FROM;
  return apiKey && from ? { apiKey, from } : null;
}

/** Where feedback and reports go by default. The repo is public, so never hardcode a personal address. */
export const TEAM_EMAIL = "jhuswec@gmail.com";
