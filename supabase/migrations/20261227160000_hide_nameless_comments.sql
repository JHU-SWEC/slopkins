-- An account without a username is hidden (20261209120000), but its comments
-- weren't: lists got a comment with nobody attached, and the post's page
-- crashed. A comment is now visible only if its author's profile is, which
-- also keeps it out of the counts. It shows once they have a username.

alter policy "comments on visible meals are readable by everyone" on public.meal_comments
  using (
    deleted_at is null
    and exists (select 1 from public.meals m where m.id = meal_id)
    and exists (select 1 from public.profiles p where p.id = user_id)
  );

alter policy "comments are readable unless blocked or reported" on public.meal_comments
  using (
    deleted_at is null
    and exists (select 1 from public.meals m where m.id = meal_id)
    and exists (select 1 from public.profiles p where p.id = user_id)
    and not (user_id = any ((select private.blocked_user_ids())::uuid[]))
    and not (id = any ((select private.reported_comment_ids())::bigint[]))
  );
