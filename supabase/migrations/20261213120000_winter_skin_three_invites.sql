-- The winter skin now takes three invites instead of five.
-- Mirrors REFERRAL_GOAL in features/auth-social/invites/shared.ts.
alter table public.profiles
  drop constraint profile_skin_requires_invites,
  add constraint profile_skin_requires_invites
    check (is_developer or referral_count >= 3 or invite_emails_sent_count >= 3
      or (not profile_skin_enabled and not profile_skin_seen));
