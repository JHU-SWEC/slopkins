-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('c0000000-0000-0000-0000-00000000000c', 'c@example.com');
insert into public.dishes (nutrislice_food_id, name) values (999000001, 'Test rice');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.token(n text) returns text language sql as $$ select 'ExponentPushToken[' || rpad(n, 22, 'x') || ']' $$;
-- Alice's notifications, oldest first.
create function pg_temp.queued() returns text[] language sql as $$
  select coalesce(array_agg(kind order by id), '{}') from public.notification_outbox where user_id = 'a0000000-0000-0000-0000-00000000000a'
$$;
create temp table t (meal bigint, comment bigint, bobs bigint);
grant all on t to authenticated;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
insert into t (meal) select public.log_meal((select id from dining_halls limit 1), 'lunch', array(select id from dishes where nutrislice_food_id = 999000001));

-- Phones
select throws_ok($$select public.register_push_token('nonsense')$$, 'Not a push token', 'only Expo tokens');
select throws_ok($$select public.register_push_token('ExponentPushToken[' || repeat('x', 900) || ']')$$, 'Not a push token', 'no huge ones');
select throws_ok($$select * from public.push_tokens$$, '42501', null, 'tokens are closed');
select throws_ok($$select * from public.notification_outbox$$, '42501', null, 'the outbox is closed');
select throws_ok($$insert into public.notification_outbox (user_id, actor_id, kind) values (auth.uid(), auth.uid(), 'follow')$$, '42501', null, 'nobody can write their own push');
select throws_ok($$select public.claim_notification(1)$$, '42501', null, 'or claim one');
select public.register_push_token(pg_temp.token('phone' || n)) from generate_series(1, 12) n;
reset role;
select is((select count(*)::int from public.push_tokens where user_id = 'a0000000-0000-0000-0000-00000000000a'), 10, 'ten phones each');
select ok(exists (select 1 from public.push_tokens where token = pg_temp.token('phone12')), 'the newest is kept');

-- A phone belongs to whoever signed in last, and only they can take it off.
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
select public.unregister_push_token(pg_temp.token('phone11'));
select public.register_push_token(pg_temp.token('phone12'));
reset role;
select ok(exists (select 1 from public.push_tokens where token = pg_temp.token('phone11')), 'can''t remove someone else''s phone');
select is((select user_id from public.push_tokens where token = pg_temp.token('phone12')), 'b0000000-0000-0000-0000-00000000000b', 'the phone moved to Bob');

-- Following, liking, saving
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
insert into public.follows (follower_id, followee_id) values ('b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
insert into public.meal_likes (user_id, meal_id) select 'b0000000-0000-0000-0000-00000000000b', meal from t;
reset role;
select is(pg_temp.queued(), '{follow}', 'follows are on, likes are off');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
delete from public.follows where follower_id = 'b0000000-0000-0000-0000-00000000000b';
insert into public.follows (follower_id, followee_id) values ('b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
delete from public.meal_likes where user_id = 'b0000000-0000-0000-0000-00000000000b';
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
insert into public.push_settings (user_id, likes, follows) values ('a0000000-0000-0000-0000-00000000000a', true, false);
select throws_ok($$insert into public.push_settings (user_id) values ('b0000000-0000-0000-0000-00000000000b')$$, '42501', null, 'only your own settings');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.push_settings), 0, 'nobody else sees them');
insert into public.meal_likes (user_id, meal_id) select 'b0000000-0000-0000-0000-00000000000b', meal from t;
reset role;
select is(pg_temp.queued(), '{follow,like}', 'following again is one push; likes once turned on');

-- Comments: one push each, and never for your own.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
update t set comment = public.add_comment(meal, 'mine');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
update t set bobs = public.add_comment(meal, 'plain');
select public.add_comment((select meal from t), 'hi @alice_t');
select public.add_comment((select meal from t), 'hi @alice_t', (select comment from t));
reset role;
select is(pg_temp.queued(), '{follow,like,comment,mention,reply}', 'comment, mention and reply: one each, best reason wins');
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c');
select public.complete_profile_onboarding('cat_t', 'Cat');
insert into t (meal) select public.log_meal((select id from dining_halls limit 1), 'dinner', array(select id from dishes where nutrislice_food_id = 999000001));
select public.set_meal_tags((select max(meal) from t), array['a0000000-0000-0000-0000-00000000000a']::uuid[]);
reset role;
select is(pg_temp.queued(), '{follow,like,comment,mention,reply,tag}', 'tagged');

-- Automatic follows are quiet, and only those.
update public.push_settings set follows = true;
delete from public.notification_outbox;
insert into private.starter_follows (profile_id) values ('a0000000-0000-0000-0000-00000000000a') on conflict do nothing;
insert into auth.users (id, email) values ('d0000000-0000-0000-0000-00000000000d', 'd@example.com');
update public.profiles set username = 'dan_t' where id = 'd0000000-0000-0000-0000-00000000000d';
select ok(exists (select 1 from public.follows where follower_id = 'd0000000-0000-0000-0000-00000000000d' and followee_id = 'a0000000-0000-0000-0000-00000000000a'), 'new accounts still follow the starters');
select is(pg_temp.queued(), '{}', 'without a push');
insert into public.follows (follower_id, followee_id) values ('c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a') on conflict do nothing;

-- Claiming
create temp table n as select id from public.notification_outbox where false;
insert into public.notification_outbox (user_id, actor_id, kind, meal_id, comment_id)
  select 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b', 'comment', meal, bobs from t where bobs is not null;
insert into n select max(id) from public.notification_outbox;
create temp table claimed as select public.claim_notification((select id from n)) as c;
select is((select c #>> '{send,body}' from claimed), 'plain', 'a claim has the comment');
select is((select jsonb_array_length(c #> '{send,tokens}') from claimed), 9, 'and every phone');
select is(public.claim_notification((select id from n)), null, 'a second claim gets nothing');
update public.notification_outbox set claimed_at = now() - interval '6 minutes';
select isnt(public.claim_notification((select id from n)), null, 'unless the first one died');
update public.notification_outbox set claimed_at = null, created_at = now() - interval '61 minutes';
select is(public.claim_notification((select id from n)), null, 'too old');
update public.notification_outbox set created_at = now();
update public.meal_comments set deleted_at = now() where id = (select bobs from t where bobs is not null);
select is(public.claim_notification((select id from n)), null, 'comment deleted');
select isnt((select sent_at from public.notification_outbox where id = (select id from n)), null, 'and it is not tried again');
update public.meal_comments set deleted_at = null;
update public.notification_outbox set claimed_at = null, sent_at = null;
insert into public.user_blocks (blocker_id, blocked_id) values ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b');
select is(public.claim_notification((select id from n)), null, 'blocked');
delete from public.user_blocks;
update public.notification_outbox set sent_at = now() - interval '16 minutes', tickets = '{"t1":"x"}';
select is(public.claim_notification((select id from n)), '{"receipts":{"t1":"x"}}', 'later, the receipts');

-- The sweep
update public.notification_outbox set sent_at = null, claimed_at = null, tickets = null, created_at = now() - interval '61 minutes';
select private.sweep_notifications();
select is(pg_temp.queued(), '{}', 'unsent rows are dropped after an hour');

-- A broken push never undoes what caused it.
alter table public.notification_outbox add constraint broken check (false) not valid;
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select lives_ok($$select public.add_comment((select meal from t where bobs is not null), 'still saved')$$, 'comment saved');
select lives_ok($$insert into public.saved_plates (user_id, meal_id, dining_hall_id, dish_ids) select auth.uid(), m.id, m.dining_hall_id, array(select id from public.dishes limit 1) from public.meals m where m.id = (select meal from t where bobs is not null)$$, 'plate saved');
reset role;
select ok(exists (select 1 from public.meal_comments where body = 'still saved'), 'the comment is there');

select * from finish();
rollback;
