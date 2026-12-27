/** Whether this looks like someone's invite code (profiles.referral_code). */
export function validReferralCode(code: string | undefined): code is string {
  return code?.length === 36 && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(code);
}

/** The invite code in pasted text: a whole invite link, or just the code. */
export function inviteCodeFrom(text: string): string | null {
  const trimmed = text.trim();
  const code = trimmed.match(/\/auth\/invite\/([a-f0-9-]{36})(?=$|[/?#\s])/i)?.[1] ?? trimmed;
  return validReferralCode(code) ? code.toLowerCase() : null;
}
