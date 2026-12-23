// Sends one row of notification_outbox through Expo's push service.
import type { SupabaseClient } from "@supabase/supabase-js";
import { pushMessage, type PushToSend } from "./message";

const EXPO = "https://exp.host/--/api/v2/push";
const TIMEOUT_MS = 8_000;

type Answer = { status: "ok"; id?: string } | { status: "error"; details?: { error?: string } };
type Claimed = { send?: PushToSend; receipts?: Record<string, string> } | null;

/** Expo didn't take it, so the row goes back for the next try. */
class NotSent extends Error {}

/**
 * Claims the row first, so a second call for it does nothing. `request` is
 * fetch, except in tests.
 */
export async function deliver(admin: SupabaseClient, id: number, request: typeof fetch = fetch): Promise<"sent" | "checked" | "nothing" | "later"> {
  const { data, error } = await admin.rpc("claim_notification", { p_id: id });
  if (error) throw error;
  const claimed = data as Claimed;
  const row = () => admin.from("notification_outbox");

  if (claimed?.receipts) {
    const tickets = claimed.receipts;
    const receipts = await ask<Record<string, Answer>>(request, "/getReceipts", { ids: Object.keys(tickets) });
    await forgetPhones(admin, Object.entries(receipts).flatMap(([ticket, answer]) => (isGone(answer) ? [tickets[ticket]] : [])));
    await row().update({ tickets: null }).eq("id", id);
    return "checked";
  }
  if (!claimed?.send) return "nothing";

  const { tokens } = claimed.send;
  const message = { ...pushMessage(claimed.send), sound: "default" };
  let answers: Answer[];
  try {
    // One request per outbox row, and ten phones at most, so this never nears Expo's limit of 100.
    answers = await ask<Answer[]>(request, "/send", tokens.map((to) => ({ to, ...message })));
  } catch (problem) {
    if (!(problem instanceof NotSent)) throw problem;
    console.error("[push]", problem.message);
    await row().update({ claimed_at: null }).eq("id", id);
    return "later";
  }
  const sent = tokens.flatMap((token, index) => {
    const answer = answers[index];
    return answer?.status === "ok" && answer.id ? [[answer.id, token]] : [];
  });
  await row().update({ sent_at: new Date().toISOString(), tickets: sent.length ? Object.fromEntries(sent) : null }).eq("id", id);
  await forgetPhones(admin, tokens.filter((_, index) => isGone(answers[index])));
  const problems = answers.flatMap((answer) => (answer.status === "error" && !isGone(answer) ? [answer.details?.error ?? "unknown"] : []));
  if (problems.length) console.error("[push] refused by Expo:", problems.join(", "));
  return "sent";
}

/** The app was deleted, or notifications were turned off for it. */
const isGone = (answer: Answer | undefined) => answer?.status === "error" && answer.details?.error === "DeviceNotRegistered";

async function forgetPhones(admin: SupabaseClient, tokens: string[]) {
  if (tokens.length) await admin.from("push_tokens").delete().in("token", tokens);
}

async function ask<T>(request: typeof fetch, path: string, body: unknown): Promise<T> {
  const key = process.env.EXPO_ACCESS_TOKEN;
  let response: Response;
  try {
    response = await request(EXPO + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new NotSent("Expo didn't answer");
  }
  const answer = (await response.json().catch(() => null)) as { data?: T } | null;
  if (!response.ok || !answer?.data) throw new NotSent(`Expo answered ${response.status}`);
  return answer.data;
}
