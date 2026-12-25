-- Push notifications for the iPhone app.
--
-- Triggers on follows, comments, mentions, tags, likes and saves add a row to
-- notification_outbox. That row calls the website (/api/internal/push), which
-- claims it and sends it through Expo's push service. A job every five minutes
-- retries what wasn't sent and collects Apple's answers about dead phones.
--
-- The website's address and the secret it checks come from the Vault. Until
-- both are set, nothing is sent and nothing else changes:
--   select vault.create_secret('https://<site>/api/internal/push', 'push_webhook_url');
--   select vault.create_secret('<same as PUSH_WEBHOOK_SECRET on Vercel>', 'push_webhook_secret');

create extension if not exists pg_net with schema extensions;

-- ============================================================
-- Phones, and what each person wants to hear about
-- ============================================================
create table public.push_tokens (
  token text primary key check (token ~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,64}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_id_idx on public.push_tokens (user_id, last_seen_at desc);
-- Closed to users: they go through the two functions below.
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

/* No row means the defaults. `comments` covers replies and mentions, `likes` covers saves. */
create table public.push_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  comments boolean not null default true,
  tags boolean not null default true,
  follows boolean not null default true,
  likes boolean not null default false
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from anon, authenticated;
grant select, insert, update on public.push_settings to authenticated;
create policy "users read their own push settings" on public.push_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "users add their own push settings" on public.push_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "users change their own push settings" on public.push_settings
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

/* This phone gets your notifications from now on, and nobody else's. */
create function public.register_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if p_token is null or p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,64}\]$' then
    raise exception 'Not a push token';
  end if;
  -- One at a time per person, so the limit below holds.
  perform pg_advisory_xact_lock(hashtextextended('push_tokens:' || me::text, 0));
  insert into public.push_tokens (token, user_id) values (p_token, me)
  on conflict (token) do update set user_id = me, last_seen_at = now();
  -- Ten phones each is plenty, and keeps one account from making us send thousands.
  delete from public.push_tokens t
  where t.user_id = me and t.token not in (
    select k.token from public.push_tokens k where k.user_id = me
    order by k.last_seen_at desc, (k.token = p_token) desc limit 10
  );
end;
$$;

/* Signing out: this phone stops getting your notifications. */
create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

revoke all on function public.register_push_token(text), public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text), public.unregister_push_token(text) to authenticated;

-- ============================================================
-- The outbox
-- ============================================================
create table public.notification_outbox (
  id bigint generated always as identity primary key,
  -- Who hears about it, and who did it.
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('comment', 'reply', 'mention', 'tag', 'follow', 'like', 'save')),
  meal_id bigint references public.meals (id) on delete cascade,
  comment_id bigint references public.meal_comments (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Being sent. A claim over five minutes old means the sender died, so it's tried again.
  claimed_at timestamptz,
  -- Sent, or found to be no longer worth sending.
  sent_at timestamptz,
  -- Expo's ticket for each phone, {ticket: token}, until we've asked what became of them.
  tickets jsonb
);
-- One push per comment, however many reasons there are for it.
create unique index notification_outbox_comment_idx on public.notification_outbox (user_id, comment_id) where comment_id is not null;
-- Rows stay a day, so liking, unliking and liking again is one push, not three.
create unique index notification_outbox_once_idx on public.notification_outbox (user_id, actor_id, kind, meal_id)
  nulls not distinct where comment_id is null;
create index notification_outbox_created_at_idx on public.notification_outbox (created_at);
create index notification_outbox_actor_id_idx on public.notification_outbox (actor_id);
create index notification_outbox_meal_id_idx on public.notification_outbox (meal_id);
create index notification_outbox_comment_id_idx on public.notification_outbox (comment_id);
-- Closed: only the triggers and the website's secret key touch it.
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;

create function private.wants_push(p_user uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.push_tokens t where t.user_id = p_user)
    and coalesce((
      select case
        when p_kind in ('comment', 'reply', 'mention') then s.comments
        when p_kind = 'tag' then s.tags
        when p_kind = 'follow' then s.follows
        else s.likes
      end
      from public.push_settings s where s.user_id = p_user
    ), p_kind not in ('like', 'save'));
$$;

create function private.queue_push(p_user uuid, p_actor uuid, p_kind text, p_meal bigint default null, p_comment bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = p_actor or not private.wants_push(p_user, p_kind) then
    return;
  end if;
  if p_comment is null then
    insert into public.notification_outbox (user_id, actor_id, kind, meal_id)
    values (p_user, p_actor, p_kind, p_meal)
    on conflict do nothing;
  else
    -- Same order as the Notifications page: a reply, then a mention, then a comment on your post.
    insert into public.notification_outbox (user_id, actor_id, kind, meal_id, comment_id)
    values (p_user, p_actor, p_kind, p_meal, p_comment)
    on conflict (user_id, comment_id) where comment_id is not null do update set kind = excluded.kind
      where notification_outbox.kind = 'comment';
  end if;
end;
$$;

-- One function per table. Whatever goes wrong inside, the comment, like or
-- follow itself must still be saved: a push can be lost, those can't.
create function private.push_on_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Set while a new account follows the starter accounts by itself.
  if coalesce(current_setting('slopkins.automatic_follows', true), '') <> 'on' then
    perform private.queue_push(new.followee_id, new.follower_id, 'follow');
  end if;
  return null;
exception when others then
  raise warning 'push not queued: %', sqlerrm;
  return null;
end;
$$;

create function private.push_on_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(parent.user_id, new.user_id, 'reply', new.meal_id, new.id)
    from public.meal_comments parent where parent.id = new.parent_id and parent.deleted_at is null;
  perform private.queue_push(m.user_id, new.user_id, 'comment', new.meal_id, new.id)
    from public.meals m where m.id = new.meal_id
      and not exists (select 1 from public.notification_outbox o where o.user_id = m.user_id and o.comment_id = new.id);
  return null;
exception when others then
  raise warning 'push not queued: %', sqlerrm;
  return null;
end;
$$;

create function private.push_on_mention() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(new.user_id, c.user_id, 'mention', c.meal_id, c.id)
    from public.meal_comments c where c.id = new.comment_id;
  return null;
exception when others then
  raise warning 'push not queued: %', sqlerrm;
  return null;
end;
$$;

create function private.push_on_tag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(new.user_id, m.user_id, 'tag', m.id) from public.meals m where m.id = new.meal_id;
  return null;
exception when others then
  raise warning 'push not queued: %', sqlerrm;
  return null;
end;
$$;

-- Likes and saved plates: both have the person and the meal.
create function private.push_on_like_or_save() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(m.user_id, new.user_id, tg_argv[0], m.id) from public.meals m where m.id = new.meal_id;
  return null;
exception when others then
  raise warning 'push not queued: %', sqlerrm;
  return null;
end;
$$;

create trigger follows_push after insert on public.follows
  for each row execute function private.push_on_follow();
create trigger meal_comments_push after insert on public.meal_comments
  for each row execute function private.push_on_comment();
create trigger comment_mentions_push after insert on public.comment_mentions
  for each row execute function private.push_on_mention();
create trigger meal_tags_push after insert on public.meal_tags
  for each row execute function private.push_on_tag();
create trigger meal_likes_push after insert on public.meal_likes
  for each row execute function private.push_on_like_or_save('like');
create trigger saved_plates_push after insert on public.saved_plates
  for each row execute function private.push_on_like_or_save('save');

-- Same as before (20261209120000_hide_accounts_until_username), plus the flag:
-- without it every sign-up would buzz all the starter accounts.
create or replace function private.follow_starters_on_username()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('slopkins.automatic_follows', 'on', true);
  insert into public.follows (follower_id, followee_id)
  select new.id, s.profile_id
  from private.starter_follows s
  where s.profile_id <> new.id
  on conflict do nothing;
  perform set_config('slopkins.automatic_follows', '', true);
  return new;
end;
$$;

-- ============================================================
-- Telling the website, and trying again
-- ============================================================
/* Asks the website to handle one outbox row. It sends only the row's id. Runs after the transaction commits. */
create function private.call_push_webhook(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_url' limit 1);
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1);
begin
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url => v_url,
    body => jsonb_build_object('id', p_id),
    headers => jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_secret),
    timeout_milliseconds => 10000
  );
end;
$$;

create function private.push_webhook_on_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.call_push_webhook(new.id);
  return null;
exception when others then
  raise warning 'push webhook not called: %', sqlerrm;
  return null;
end;
$$;
create trigger notification_outbox_webhook after insert on public.notification_outbox
  for each row execute function private.push_webhook_on_insert();

/*
 * Hands one row to the website, once. Returns
 *   {send: {...}}      what to send, and to which phones
 *   {receipts: {...}}  sent a while ago: the tickets to ask Expo about
 *   null               nothing to do: sent already, being sent, too old, or no longer true
 */
create function public.claim_notification(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.notification_outbox;
  v_tokens text[];
begin
  update public.notification_outbox o set claimed_at = now()
  where o.id = p_id and o.sent_at is null and o.created_at > now() - interval '1 hour'
    and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
  returning * into n;

  if not found then
    return (
      select jsonb_build_object('receipts', o.tickets) from public.notification_outbox o
      where o.id = p_id and o.tickets is not null and o.sent_at < now() - interval '15 minutes'
    );
  end if;

  -- Things change between the tap and the push: check it all again.
  if private.wants_push(n.user_id, n.kind)
    and not private.blocked_between(n.user_id, n.actor_id)
    and (n.meal_id is null or exists (select 1 from public.meals m where m.id = n.meal_id and m.deleted_at is null))
    and (n.comment_id is null or exists (
      select 1 from public.meal_comments c where c.id = n.comment_id and c.deleted_at is null
        and not exists (select 1 from public.meal_comments p where p.id = c.parent_id and p.deleted_at is not null)))
    and (case n.kind
      when 'follow' then exists (select 1 from public.follows f where f.follower_id = n.actor_id and f.followee_id = n.user_id)
      when 'tag' then exists (select 1 from public.meal_tags t where t.meal_id = n.meal_id and t.user_id = n.user_id)
      when 'like' then exists (select 1 from public.meal_likes l where l.meal_id = n.meal_id and l.user_id = n.actor_id)
      when 'save' then exists (select 1 from public.saved_plates s where s.meal_id = n.meal_id and s.user_id = n.actor_id)
      else true
    end)
  then
    select array_agg(t.token) into v_tokens from public.push_tokens t where t.user_id = n.user_id;
  end if;
  if v_tokens is null then
    update public.notification_outbox set sent_at = now() where id = n.id;
    return null;
  end if;

  return jsonb_build_object('send', (
    select jsonb_build_object(
      'kind', n.kind, 'tokens', v_tokens, 'mealId', n.meal_id, 'commentId', n.comment_id,
      'username', p.username, 'name', coalesce(nullif(btrim(p.display_name), ''), p.username),
      'meal', m.meal, 'hall', h.name, 'body', c.body)
    from public.profiles p
    left join public.meals m on m.id = n.meal_id
    left join public.dining_halls h on h.id = m.dining_hall_id
    left join public.meal_comments c on c.id = n.comment_id
    where p.id = n.actor_id));
end;
$$;
revoke all on function public.claim_notification(bigint) from public, anon, authenticated;
grant execute on function public.claim_notification(bigint) to service_role;

create function private.sweep_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Old news isn't worth a buzz. Sent rows stay a day, for their receipts.
  delete from public.notification_outbox
  where created_at < now() - case when sent_at is null then interval '1 hour' else interval '1 day' end;

  perform private.call_push_webhook(o.id) from (
    select id from public.notification_outbox
    where (sent_at is null and created_at < now() - interval '1 minute'
        and (claimed_at is null or claimed_at < now() - interval '5 minutes'))
      or (tickets is not null and sent_at < now() - interval '15 minutes')
    order by created_at limit 200
  ) o;
end;
$$;

revoke execute on function
  private.wants_push(uuid, text), private.queue_push(uuid, uuid, text, bigint, bigint),
  private.push_on_follow(), private.push_on_comment(), private.push_on_mention(), private.push_on_tag(),
  private.push_on_like_or_save(), private.follow_starters_on_username(),
  private.call_push_webhook(bigint), private.push_webhook_on_insert(), private.sweep_notifications()
  from public, anon, authenticated;

select cron.schedule('sweep-notifications', '*/5 * * * *', $$select private.sweep_notifications();$$);
