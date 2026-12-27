-- npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

delete from public.blocked_terms;
insert into public.blocked_terms (term, match) values
  ('badword', 'word'), ('two words', 'word'), ('vileword', 'anywhere'), ('zreserved', 'name_exact'), ('zofficial', 'name_anywhere'),
  ('vilewordberry', 'allow'), ('arroz badword', 'allow');
select throws_ok($$insert into public.blocked_terms (term) values ('w0rd')$$, '23514', null, 'a term that could never match is refused');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.dishes (nutrislice_food_id, name) values (999000001, 'Test rice');

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
-- A post, ranking note, comment and bio from before "badword" was on the list.
create temp table t (meal bigint, other bigint, comment bigint);
grant all on t to authenticated;
delete from public.blocked_terms where term = 'badword';
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');
select public.complete_profile_onboarding('alice_t', 'Alice');
insert into t (meal, other) select
  public.log_meal((select id from dining_halls limit 1), 'lunch', array(select id from dishes where nutrislice_food_id = 999000001),
    p_photo_path => 'a0000000-0000-0000-0000-00000000000a/1.jpg', p_caption => 'badword soup'),
  public.log_meal((select id from dining_halls limit 1), 'lunch', array(select id from dishes where nutrislice_food_id = 999000001));
select public.rank_plate((select meal from t), 'liked', 0, 'badword note');
select public.rank_plate((select other from t), 'liked', 1);
update t set comment = public.add_comment(meal, 'badword');
update public.profiles set bio = 'badword' where id = 'a0000000-0000-0000-0000-00000000000a';
reset role;
insert into public.blocked_terms (term) values ('badword');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a');

-- New text
select throws_ok($$select public.add_comment((select meal from t), 'you BadWord!')$$, 'SK001', null, 'comment refused');
select throws_ok($$select public.add_comment((select meal from t), 'two, WORDS')$$, 'SK001', null, 'phrase refused');
select throws_ok($$select public.set_meal_caption((select other from t), 'so badword')$$, 'SK001', null, 'caption refused');
select throws_ok($$select public.log_meal((select id from dining_halls limit 1), 'lunch', array(select id from dishes where nutrislice_food_id = 999000001), p_custom_title => 'badword')$$, 'SK001', null, 'title refused');
select throws_ok($$select public.rank_plate((select other from t), 'liked', 0, 'badword')$$, 'SK001', null, 'ranking note refused');
select throws_ok($$update public.profiles set major = 'Badword Studies'$$, 'SK001', null, 'major refused');
select throws_ok($$update public.profiles set display_name = 'Badword'$$, 'SK001', null, 'display name refused');
select throws_ok($$update public.profiles set username = 'x_badword'$$, 'SK001', null, 'username refused');
select throws_ok($$update public.profiles set display_name = 'Z Reserved'$$, 'SK001', null, 'reserved name refused');
select lives_ok($$update public.profiles set display_name = 'Zreserved Fan'$$, 'reserved word inside a longer name passes');
select lives_ok($$select public.add_comment((select meal from t), 'zreserved badwordy class cumin')$$, 'reserved words and lookalikes pass in comments');

-- How each kind of term matches
select throws_ok($$select public.add_comment((select meal from t), E'B\u00e4dw\u00f6rd')$$, 'SK001', null, 'accents do not hide a word');
select throws_ok($$select public.add_comment((select meal from t), 'badword99')$$, 'SK001', null, 'digits do not hide a word');
select throws_ok($$select public.add_comment((select meal from t), 'you vilewords')$$, 'SK001', null, 'an "anywhere" term is found inside a word');
select lives_ok($$select public.add_comment((select meal from t), 'badwords')$$, 'a "word" term is not');
select lives_ok($$select public.add_comment((select meal from t), 'Arroz-Badword with a vilewordberry')$$, 'allowed dishes pass');
select throws_ok($$select public.add_comment((select meal from t), 'vilewordberry vileword')$$, 'SK001', null, 'an allowed dish does not cover for a blocked word');
select lives_ok($$select public.add_comment((select meal from t), E'cr\u00e8me br\u00fbl\u00e9e, \u5bff\u53f8 and 100%')$$, 'accents, other alphabets and symbols pass');
select throws_ok($$update public.profiles set username = 'xx_zofficial_xx'$$, 'SK001', null, 'a "name_anywhere" term is refused inside a name');
select lives_ok($$select public.add_comment((select meal from t), 'zofficial')$$, 'and passes in a comment');

-- Text posts
select throws_ok($$select public.create_text_post('so badword')$$, 'SK001', null, 'text post refused');
select lives_ok($$select public.create_text_post('so good')$$, 'text post passes');

-- Old text doesn't get in the way
select lives_ok($$select public.rank_plate((select other from t), 'liked', 0)$$, 're-rank beside an old note');
select lives_ok($$select public.rank_plate((select meal from t), 'fine', 0)$$, 'move the plate with the old note');
select lives_ok($$select public.remove_meal_photo((select meal from t))$$, 'remove a photo');
select lives_ok($$update public.profiles set grade = 'Junior', featured_badges = '{}'$$, 'change the rest of a profile');
select lives_ok($$select public.soft_delete_comment((select comment from t))$$, 'delete an old comment');
select lives_ok($$select public.set_meal_caption((select meal from t), 'fixed now')$$, 'fix an old caption');
select lives_ok($$select public.soft_delete_meal((select meal from t))$$, 'delete an old post');

select throws_ok('select * from public.blocked_terms', '42501', null, 'users cannot read the list');
reset role;
set local role anon;
select throws_ok('select * from public.blocked_terms', '42501', null, 'visitors cannot read the list');
reset role;

-- A placeholder name made of blocked letters still signs up.
insert into public.blocked_terms (term, match) values ('abc', 'anywhere');
select lives_ok($$insert into auth.users (id, email) values ('abcabcab-cabc-abca-bcab-cabcabcabcab', 'c@example.com')$$, 'a new account always gets its placeholder');
select matches((select username from public.profiles where id = 'abcabcab-cabc-abca-bcab-cabcabcabcab'), '^user_.*abc', 'made of those letters');
select * from finish();
rollback;
