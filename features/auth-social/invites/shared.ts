export const INVITE_PROMPT_COOKIE = "slopkins_invite_prompt";
export const REFERRAL_COOKIE = "slopkins_referral";
// Mirrored by the profile_skin_requires_invites check on profiles. Change both together.
export const REFERRAL_GOAL = 3;
export const PROFILE_SKIN_ELIGIBILITY =
  `is_developer.eq.true,invite_emails_sent_count.gte.${REFERRAL_GOAL},referral_count.gte.${REFERRAL_GOAL}`;

export function winterInvitesLeft(profile: {
  is_developer: boolean;
  invite_emails_sent_count: number;
  referral_count: number;
}) {
  if (profile.is_developer) return 0;
  return Math.max(0, REFERRAL_GOAL - Math.max(profile.invite_emails_sent_count, profile.referral_count));
}

export function validReferralCode(code: string | undefined): code is string {
  return code?.length === 36 && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(code);
}
export const INVITE_DESCRIPTION = "See what friends are eating, rate dining hall meals, and find something new to try.";
export const INVITE_SHARE_HINT = "Share a signup link with a friend.";

export function getInviteAppUrl() {
  const url = process.env.SLOPKINS_APP_URL;
  if (url && /^https?:\/\//i.test(url) && URL.canParse(url)) return url;
}

export function referralUrl(origin: string, code: string) {
  return new URL(`/auth/invite/${code}`, origin).href;
}

export function normalizeInviteEmail(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  const [local] = email.split("@");
  const pattern = /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  return local.length <= 64 && pattern.test(email) ? email : null;
}

export const INVITE_EMAIL_SUBJECT = "You’re invited to Slopkins";

export function inviteEmailText(displayName: string, url: string) {
  return `${displayName} invited you to Slopkins. ${INVITE_DESCRIPTION}\n\nJoin Slopkins: ${url}`;
}

export function inviteReturnPath(from: string | string[] | undefined) {
  return from === "settings" ? "/feed?settings=1" : "/feed";
}
