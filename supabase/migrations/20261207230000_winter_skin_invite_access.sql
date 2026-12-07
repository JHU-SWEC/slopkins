alter table public.profiles
  add column invite_emails_sent_count integer not null default 0 check (invite_emails_sent_count >= 0),
  drop constraint profile_skin_requires_referrals,
  add constraint profile_skin_requires_invites
    check (is_developer or referral_count >= 5 or invite_emails_sent_count >= 5
      or (not profile_skin_enabled and not profile_skin_seen));

create table private.friend_invite_emails_sent (
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_hash text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  primary key (sender_id, recipient_hash)
);

alter table private.friend_invite_emails_sent enable row level security;
revoke all on private.friend_invite_emails_sent from public, anon, authenticated, service_role;

-- Called after the provider accepts the email. Replays and repeat recipients
-- leave the count unchanged, even after the short-lived reservation expires.
create function public.record_friend_invite_email_sent(p_reservation uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  sender uuid;
  recipient text;
begin
  select sender_id, recipient_hash into sender, recipient
    from private.friend_invite_email_attempts where id = p_reservation;
  if not found then return false; end if;

  insert into private.friend_invite_emails_sent (sender_id, recipient_hash)
    values (sender, recipient) on conflict do nothing;
  if found then
    update public.profiles set invite_emails_sent_count = invite_emails_sent_count + 1
      where id = sender;
  end if;
  return true;
end;
$$;

revoke all on function public.record_friend_invite_email_sent(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.record_friend_invite_email_sent(uuid) to service_role;
