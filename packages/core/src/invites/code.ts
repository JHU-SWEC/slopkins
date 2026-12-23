/** Whether this looks like someone's invite code (profiles.referral_code). */
export function validReferralCode(code: string | undefined): code is string {
  return code?.length === 36 && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(code);
}
