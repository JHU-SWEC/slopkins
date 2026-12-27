-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create temp table t (post bigint, theirs bigint, reply bigint, mine bigint);
grant all on t to authenticated;
create function pg_temp.comments() returns bigint[] language sql as $$
  select array_agg((c ->> 'id')::bigint order by (c ->> 'id')::bigint)
  from t, jsonb_array_elements(public.get_comments_page(t.post) -> 'items') c;
$$;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
insert into t (post) select public.create_text_post('hello');
update t set mine = public.add_comment(post, 'mine');

-- b never picked a username.
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
update t set theirs = public.add_comment(post, 'hi'), reply = public.add_comment(post, 'a reply', mine);
select is(pg_temp.comments(), (select array[mine, theirs] from t), 'they see their own comment');

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select is(pg_temp.comments(), (select array[mine] from t), 'nobody else does');
select is(
  (select (c ->> 'replyCount')::int from t, jsonb_array_elements(public.get_comments_page(t.post) -> 'items') c),
  0, 'and their reply is not counted');
select is(
  (select jsonb_path_query_array(public.get_post_detail_v2(post), '$.posts[0].thread.items[*].body') from t),
  '["mine"]'::jsonb, 'the post has no comment without an author');
select is((select public.get_comment_focus(post, theirs) from t), null, 'a link to the hidden comment finds nothing');

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from public.meal_comments c where c.user_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'visitors do not see it');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b');
select public.complete_profile_onboarding('bob_t', 'Bob');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select is(pg_temp.comments(), (select array[mine, theirs] from t), 'it shows once they have a username');
select is(
  (select (c ->> 'replyCount')::int from t, jsonb_array_elements(public.get_comments_page(t.post) -> 'items') c where (c ->> 'id')::bigint = t.mine),
  1, 'and so does the reply');
select * from finish();
rollback;
