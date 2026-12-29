-- "users save plates as themselves" (20261126150000) only checked the user, so
-- a plate could be saved from any meal id: a post that was deleted, hidden by a
-- report, or by someone who blocked you or whom you blocked. The save still
-- counted toward that post's saves (meal_save_counts), which nobody who can't
-- see the post should be able to change.
--
-- The meal has to be one the saver can see. The subquery goes through the meals
-- select policy, so deleted, reported and blocked posts don't pass. A null
-- meal_id (a plate saved from a post since gone) is still allowed.

alter policy "users save plates as themselves" on public.saved_plates
  with check (
    (select auth.uid()) = user_id
    and (meal_id is null or exists (select 1 from public.meals m where m.id = meal_id))
  );
