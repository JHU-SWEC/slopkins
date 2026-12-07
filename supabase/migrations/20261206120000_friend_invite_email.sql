create table private.friend_invite_email_attempts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null,
  recipient_hash text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);

alter table private.friend_invite_email_attempts enable row level security;
revoke all on private.friend_invite_email_attempts from public, anon, authenticated, service_role;
create index friend_invite_email_sender_idx on private.friend_invite_email_attempts (sender_id, created_at);
create index friend_invite_email_recipient_idx on private.friend_invite_email_attempts (recipient_hash, created_at);
create index friend_invite_email_expiry_idx on private.friend_invite_email_attempts (created_at);

create function public.reserve_friend_invite_email(
  p_sender uuid, p_recipient_hash text, p_sender_limit integer, p_recipient_limit integer
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cutoff timestamptz;
  reservation uuid;
begin
  if p_sender_limit is null or p_sender_limit < 1
    or p_recipient_limit is null or p_recipient_limit < 1 then
    raise exception 'Invite limits must be positive.' using errcode = '22023';
  end if;

  -- shortcut: serialize short reservations globally, partition the lock if invite volume warrants it.
  perform pg_advisory_xact_lock(794310623710028);
  cutoff := clock_timestamp() - interval '24 hours';

  if exists (
    select 1 from private.friend_invite_email_attempts
    where sender_id = p_sender and recipient_hash = p_recipient_hash and created_at > cutoff
  ) or (
    select count(*) from private.friend_invite_email_attempts where sender_id = p_sender and created_at > cutoff
  ) >= p_sender_limit or (
    select count(*) from private.friend_invite_email_attempts where recipient_hash = p_recipient_hash and created_at > cutoff
  ) >= p_recipient_limit then
    return null;
  end if;

  insert into private.friend_invite_email_attempts (sender_id, recipient_hash)
    values (p_sender, p_recipient_hash) returning id into reservation;
  return reservation;
end;
$$;

revoke all on function public.reserve_friend_invite_email(uuid, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_friend_invite_email(uuid, text, integer, integer)
  to service_role;

select cron.schedule(
  'expire-friend-invite-email-attempts',
  '0 * * * *',
  $job$delete from private.friend_invite_email_attempts where created_at <= now() - interval '24 hours'$job$
);
