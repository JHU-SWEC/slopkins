-- A full rebuild of this derived table must satisfy the production safe-update guard.
create or replace function private.refresh_menu_embedding_identities()
returns void language plpgsql set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  delete from private.menu_embedding_identities where food_id is not null;
  with observations as materialized (
    select o.*
    from private.menu_snapshot_inputs i
    cross join lateral jsonb_to_recordset(i.observations) as o(
      food_id bigint, model text, prompt_version integer, name text, vector_key text
    )
    where i.service_date between v_today - 8 and v_today + 8
  ), conflicts as (
    select food_id from observations group by food_id having count(distinct name) > 1
    union
    select food_id from observations group by food_id, model, prompt_version having count(distinct vector_key) > 1
  ), blocked as (
    insert into private.dish_embedding_blocks (food_id)
    select food_id from conflicts
    on conflict do nothing
  )
  insert into private.menu_embedding_identities (food_id, model, prompt_version, name, vector_key)
  select food_id, model, prompt_version, min(name), min(vector_key)
  from observations o
  where not exists (select 1 from conflicts c where c.food_id = o.food_id)
  group by food_id, model, prompt_version;
end;
$$;
