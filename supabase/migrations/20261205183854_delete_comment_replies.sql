-- Deleting a comment deletes its replies too, as on Instagram and YouTube.
-- Before this, the replies stayed and the thread reads (list_reads.thread_page)
-- showed them as top-level comments, so deleting one comment with two replies
-- dropped the count by one and moved the replies up.
--
-- The permission check is unchanged and applies to the comment you delete
-- (its author or the post's owner); its replies go with it whoever wrote them.
create or replace function public.soft_delete_comment(p_comment_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.meal_comments c
  set deleted_at = now()
  from public.meals m
  where c.id = p_comment_id
    and m.id = c.meal_id
    and c.deleted_at is null
    and (select auth.uid()) in (c.user_id, m.user_id);
  if not found then
    raise exception 'Comment not found';
  end if;

  update public.meal_comments
  set deleted_at = now()
  where parent_id = p_comment_id
    and deleted_at is null;
end;
$$;
