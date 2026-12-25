import "server-only";
import { emailSender } from "@/lib/email";
import { getInviteAppUrl } from "./shared";

export function getInviteEmailConfig() {
  const hashKey = process.env.FRIEND_INVITE_HASH_KEY;
  const senderLimit = Number(process.env.FRIEND_INVITE_SENDER_DAILY_LIMIT);
  const recipientLimit = Number(process.env.FRIEND_INVITE_RECIPIENT_DAILY_LIMIT);
  const appUrl = getInviteAppUrl();
  if (!emailSender() || !hashKey || !process.env.SUPABASE_SECRET_KEY || !appUrl?.startsWith("https://")) return null;
  if (![senderLimit, recipientLimit].every((limit) => Number.isInteger(limit) && limit > 0 && limit <= 2_147_483_647)) return null;
  return { hashKey, appUrl, senderLimit, recipientLimit };
}
