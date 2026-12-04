-- Plate-scan retraining pipeline (scripts/plate-scan/train/README.md).
--
-- plate_scan_models: one row per training run, promoted or not, with its test
--   scores. The newest promoted row is the live fine-tuned text encoder; its
--   embeddings sit in dish_embeddings under model '<base>+jhu'. Compare
--   promoted_at with plate_scans.created_at to see which run a scan used.
-- "plate-scan-models" bucket: the fine-tuned weights (only the layers that
--   were trained, about 13 MB each). Private.
--
-- Only the GitHub Actions jobs touch either, with the secret key (which
-- bypasses RLS), so there are no grants or policies for users.

create table public.plate_scan_models (
  id bigint generated always as identity primary key,
  base_model text not null,          -- MODEL in features/plate-scan/model.ts
  prompt_version int not null,
  trained_at timestamptz not null default now(),
  photos int not null,               -- labeled photos available to the run
  train_photos int not null,
  test_photos int not null,
  metrics jsonb not null,            -- { base, live?, tuned }: top1 and recall@8 on the test photos
  weights_path text,                 -- in the plate-scan-models bucket; null if not promoted
  promoted_at timestamptz            -- null: it didn't beat the live model
);

create index plate_scan_models_promoted_at_idx on public.plate_scan_models (promoted_at desc)
  where promoted_at is not null;

alter table public.plate_scan_models enable row level security;
revoke all on public.plate_scan_models from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plate-scan-models', 'plate-scan-models', false, 52428800, array['application/octet-stream'])
on conflict (id) do nothing;
