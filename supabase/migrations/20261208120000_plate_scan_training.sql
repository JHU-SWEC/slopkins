-- Plate-scan retraining pipeline (scripts/plate-scan/train/README.md).
--
-- plate_scan_models: one row per training run, promoted or not, with its
--   cross-validated scores. The newest promoted row is the live fine-tuned
--   text encoder; its embeddings sit in dish_embeddings under model
--   '<base>+jhu'. Compare promoted_at with plate_scans.created_at to see which
--   run a scan used (plate_scans.model says whether it used tuned vectors).
-- "plate-scan-models" bucket: the fine-tuned weights (only the layers that
--   were trained, about 13 MB each). Private.
-- write_tuned_dish_embeddings: the only way to store '<base>+jhu' rows, since
--   dish_embeddings takes no direct writes (20261203140000_menu_snapshots.sql).
--
-- Only the GitHub Actions jobs touch these, with the secret key, so there are
-- no grants or policies for users.

create table public.plate_scan_models (
  id bigint generated always as identity primary key,
  base_model text not null,          -- MODEL in features/plate-scan/model.ts
  prompt_version int not null,
  trained_at timestamptz not null default now(),
  examples int not null check (examples >= 0), -- labeled meals the run learned from
  metrics jsonb not null,            -- { base, live?, tuned }: cross-validated top-1 and recall@8
  weights_path text,                 -- in the plate-scan-models bucket; null if not promoted
  promoted_at timestamptz,           -- null: it didn't beat the live model
  check ((weights_path is null) = (promoted_at is null))
);

create index plate_scan_models_promoted_at_idx on public.plate_scan_models (promoted_at desc)
  where promoted_at is not null;

alter table public.plate_scan_models enable row level security;
revoke all on public.plate_scan_models from public, anon, authenticated;
grant select, insert on public.plate_scan_models to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plate-scan-models', 'plate-scan-models', false, 52428800, array['application/octet-stream'])
on conflict (id) do nothing;

-- Stores fine-tuned embeddings next to the original ones. A row is written
-- only where the original model has a row for that food id under the same
-- name, so tuned rows follow the menu snapshots' identities and blocks.
-- Nutrislice ids only: the fixed menus' (negative ids) read policy checks
-- each row against the original model's published observations.
create function public.write_tuned_dish_embeddings(p_model text, p_prompt_version integer, p_rows jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_base text := left(p_model, length(p_model) - length('+jhu'));
  v_written integer;
begin
  if p_model not like '%+jhu' then
    raise exception 'Only fine-tuned (+jhu) models are written here';
  end if;
  perform pg_advisory_xact_lock(61203140000);

  insert into public.dish_embeddings
    (nutrislice_food_id, model, prompt_version, name, embedding, scale, vector_key, updated_at)
  select r.food_id, p_model, p_prompt_version, r.name, r.embedding, r.scale, null, now()
  from jsonb_to_recordset(p_rows) as r(food_id bigint, name text, embedding text, scale real)
  join public.dish_embeddings b
    on (b.nutrislice_food_id, b.model, b.prompt_version, b.name) = (r.food_id, v_base, p_prompt_version, r.name)
  where r.food_id > 0 and length(r.embedding) = 684 and r.scale > 0 and r.scale <= 1
  on conflict (nutrislice_food_id, model, prompt_version) do update
    set name = excluded.name, embedding = excluded.embedding, scale = excluded.scale,
        updated_at = excluded.updated_at;
  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.write_tuned_dish_embeddings(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.write_tuned_dish_embeddings(text, integer, jsonb) to service_role;
