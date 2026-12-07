alter table public.profiles
  add column referral_code uuid not null default gen_random_uuid() unique,
  add column referral_count integer not null default 0 check (referral_count >= 0),
  add column profile_skin_enabled boolean not null default false,
  add column profile_skin_seen boolean not null default false,
  add constraint profile_skin_requires_referrals
    check (referral_count >= 5 or (not profile_skin_enabled and not profile_skin_seen));

create table private.friend_referrals (
  invitee_id uuid primary key references public.profiles (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  check (invitee_id <> inviter_id)
);

alter table private.friend_referrals enable row level security;
revoke all on private.friend_referrals from public, anon, authenticated;
create index friend_referrals_inviter_idx on private.friend_referrals (inviter_id);

create function private.prevent_profile_onboarding_reset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.username !~ '^user_[0-9a-f]{12}$' and new.username ~ '^user_[0-9a-f]{12}$' then
    raise exception 'Choose a username of your own.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger prevent_profile_onboarding_reset
  before update of username on public.profiles for each row
  execute function private.prevent_profile_onboarding_reset();

create function public.complete_profile_onboarding(
  p_username text, p_display_name text, p_referral_code uuid default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  invitee uuid := auth.uid();
  inviter uuid;
begin
  if invitee is null then
    raise exception 'Sign in required.' using errcode = '42501';
  end if;
  if p_username is null or p_username !~ '^[a-z0-9_]{3,20}$'
    or p_username ~ '^user_[0-9a-f]{12}$'
    or p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 50 then
    raise exception 'Choose a valid username and display name.' using errcode = '22023';
  end if;

  -- Resolve the inviter before updating the invitee so two incomplete accounts
  -- cannot lock each other while trying to claim each other's referral code.
  select id into inviter from public.profiles
    where referral_code = p_referral_code and id <> invitee
      and username !~ '^user_[0-9a-f]{12}$';

  update public.profiles set username = p_username, display_name = p_display_name
    where id = invitee and username ~ '^user_[0-9a-f]{12}$';
  if not found then return false; end if;

  if inviter is not null then
    -- This row update serializes increments and keeps earned credit even if
    -- an invitee later deletes their account.
    update public.profiles set referral_count = referral_count + 1 where id = inviter;
    if found then
      insert into private.friend_referrals (invitee_id, inviter_id) values (invitee, inviter);
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.complete_profile_onboarding(text, text, uuid) from public, anon;
grant execute on function public.complete_profile_onboarding(text, text, uuid) to authenticated;

-- Existing profile RLS limits these writes to the owner. The check constraint
-- prevents either flag from being enabled before the fifth credited referral.
grant update (profile_skin_enabled, profile_skin_seen) on public.profiles to authenticated;
