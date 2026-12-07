import "server-only";
import { getInviteAppUrl } from "./shared";

export function getInviteEmailConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.FRIEND_INVITE_FROM;
  const hashKey = process.env.FRIEND_INVITE_HASH_KEY;
  const senderLimit = Number(process.env.FRIEND_INVITE_SENDER_DAILY_LIMIT);
  const recipientLimit = Number(process.env.FRIEND_INVITE_RECIPIENT_DAILY_LIMIT);
  const appUrl = getInviteAppUrl();
  if (!apiKey || !from || !hashKey || !process.env.SUPABASE_SECRET_KEY || !appUrl?.startsWith("https://")) return null;
  if (![senderLimit, recipientLimit].every((limit) => Number.isInteger(limit) && limit > 0 && limit <= 2_147_483_647)) return null;
  return { apiKey, from, hashKey, appUrl, senderLimit, recipientLimit };
}
