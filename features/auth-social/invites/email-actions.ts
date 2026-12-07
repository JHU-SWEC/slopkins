"use server";

import { createHmac } from "node:crypto";
import { refresh } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { isPlaceholderUsername } from "@/features/auth-social/profile/shared";
import { getInviteEmailConfig } from "./email-config";
import { INVITE_EMAIL_SUBJECT, inviteEmailText, normalizeInviteEmail, referralUrl } from "./shared";

export type InviteEmailState = { message: string; sent?: boolean };

export async function sendInviteEmail(
  preview: string,
  formData: FormData,
): Promise<InviteEmailState> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { message: "Sign in to send an invite." };

  const config = getInviteEmailConfig();
  if (!config) return { message: "Email invites are unavailable. You can still share your link." };
  const email = normalizeInviteEmail(formData.get("email"));
  if (!email) return { message: "Enter a valid email address." };

  const { data: profile } = await supabase.from("profiles").select("username, display_name, referral_code")
    .eq("id", user.id).maybeSingle();
  if (!profile?.referral_code || isPlaceholderUsername(profile.username)) {
    return { message: "Finish setting up your profile to send an invite." };
  }
  const url = referralUrl(config.appUrl, profile.referral_code);
  const body = inviteEmailText(profile.display_name || profile.username, url);
  if (body !== preview) return { message: "Your invite has changed. Refresh the page to review it." };

  const admin = createAdminClient();
  const { data: reservation, error } = await admin.rpc("reserve_friend_invite_email", {
    p_sender: user.id,
    p_recipient_hash: createHmac("sha256", config.hashKey).update(email).digest("hex"),
    p_sender_limit: config.senderLimit,
    p_recipient_limit: config.recipientLimit,
  });
  if (error) return { message: "Email invites are unavailable. You can still share your link." };
  if (!reservation) return { message: "This invite can’t be sent right now. You can still share your link." };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `friend-invite/${reservation}`,
    },
    body: JSON.stringify({ from: config.from, to: [email], subject: INVITE_EMAIL_SUBJECT, text: body }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);

  if (response?.ok) {
    const recordSent = () => admin.rpc("record_friend_invite_email_sent", { p_reservation: reservation });
    const { data: recorded, error: recordError } = await recordSent();
    const counted = recordError ? (await recordSent()).data : recorded;
    refresh();
    return {
      message: counted ? "Invite sent" : "Invite sent, but we couldn’t save your winter skin progress.",
      sent: true,
    };
  }
  if (!response || response.status >= 500 || response.status === 409) {
    return { message: "We couldn’t confirm delivery. You can still share your invite link." };
  }
  return { message: "This invite can’t be sent right now. You can still share your link." };
}
