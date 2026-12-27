# Slopkins plate scanner: retraining notes

Handoff notes for picking the model-training work back up later. First written
2026-12-02, updated 2026-12-08 against `main` at 443a621 plus `kyle` at 1e40e40.
Training work was kept off prod on 2026-12-03. On 2026-12-08 the stage 2
pipeline was rebuilt here (see README.md) with a 30-meal minimum; it's
uncommitted on `kyle` until it gets its own PR.

## Goal

Get hands-on experience retraining an AI model by improving the "Scan plate"
dish suggestions, without making the app worse or bigger.

## How the scanner works today

- Design doc: `docs/food-recognition-plan.md` (Phase 1 shipped Dec 3, Phase 1.5
  bar items and tap data shipped, Phase 2 "trained classifier" deferred).
  Code: `features/plate-scan/`.
- **Model:** OpenAI CLIP ViT-B/32 as ONNX (`Xenova/clip-vit-base-patch32`, MIT),
  pinned by full sha in `model.ts`. `MODEL` = `clip-vit-b32@<sha8>` tags stored data.
- **Image half on the phone:** Transformers.js + ONNX Runtime WASM, `q4` weights
  (63.6 MB, downloaded once and cached). Runs in `worker.ts`.
- **Crops** (`crops.ts`, `slic.ts`): photo scaled to 768 px long side, every crop
  padded to a gray square. 2 overview crops (whole, center 60%) + 4 grid close-ups
  + up to 8 SLIC color-region crops.
- **Text half offline:** a GitHub Action (`.github/workflows/embed-dishes.yml`,
  every 3 h) publishes menu snapshots (`scripts/sync-menus.ts` → `menu_snapshots`),
  then `scripts/embed-dishes.ts` encodes new dish names with the prompts in
  `prompts.ts` (`PROMPT_VERSION = 1`, two prompts averaged).
  - Vectors live in `dish_embedding_vectors`, keyed by `vector_key` = sha256 of
    (CLIP revision, text dtype, codec, prompt version, prompts)
    (`scripts/plate-scan/vector-key.ts`). `dish_embeddings` rows point at them.
  - **Direct writes to `dish_embeddings` are revoked** since the snapshot rewrite.
    Anything that stores new vectors has to go through this keyed table.
  - Build-your-own stations use `STATION_PROMPTS` → `stations.json`
    (`npx tsx scripts/embed-dishes.ts --stations`).
- **Candidates** (`candidates.ts`): the tab's dishes minus condiments and skipped
  stations, merged by name; lookalikes (cosine > 0.9) grouped into one chip; one
  chip per build-your-own station.
- **Scoring** (`score.ts`): softmax at CLIP's logit scale 100 per crop, averaged;
  mains boosted by `log(1.5)`; top 8 chips. Then:
  - **Family dropdown** (added 2026-12-08): dishes in the same family (chicken,
    burger, fish, … in `names.ts` `dishFamily`) scoring within 3× of the family's
    best are merged into one chip with an "N chicken options" dropdown.
  - **Second pass:** for suggested stations, their items are ranked against the
    same crops (top 6).
- **Halls:** FFC and Nolan's behind `NEXT_PUBLIC_PLATE_SCAN=1` (build-time). BLC,
  Levering and Student Center tabs also need `PLATE_SCAN_TABS` (`hall/tab` list,
  `flag.ts`); some Student Center stalls are excluded until a migration adds them.
- **Checks:** unit tests `npx tsx --test features/plate-scan/*.test.ts`. Offline eval
  `scripts/eval-plate-scan.ts` on labeled photos in `scripts/plate-scan-data/`
  (gitignored; pass bar: recall@8 ≥ 0.6, +0.2 over the no-photo baseline, ≥ 25 photos).

## Constraints on any model change

- It must run in the browser through Transformers.js and WASM.
- It must match photos against **text** embeddings of dish names, because menus
  change daily. Fixed-label food classifiers don't work.
- Keep the phone download around today's size. The design doc rejected models of
  about 100 MB or more.
- The license must allow use in a product. MobileCLIP is out for this reason.

## Data you can learn from

**New since Dec 2, and the most useful thing for training:** scans now record
labeled image vectors without storing any photo.

| Table | What's in it |
|---|---|
| `plate_scans` | Each scan: hall, tab, date, model, prompt version, the chips shown, station item lists |
| `plate_scan_events` | Opens, adds and removes on the chips, in order |
| `plate_scan_meals` | Scan → the meal that was then saved and ranked, with the confirmed dishes (from `meal_dishes`) |
| `plate_scan_vectors` | The 2 overview crop vectors (whole + center) from the phone's own q4 encoder, int8 + scale |

- Joined, `plate_scan_vectors` + `plate_scan_meals` give (image vector → correct
  dishes) pairs. Since the image half stays frozen in stages 1 and 2, image
  vectors are all the training needs. No photo download or re-encoding, and no
  drift between Python's resizing and the phone's (that was about 0.93 cosine).
- Limits:
  - Only the 2 overview crops are stored (layout `full-center-60-v1`), not the
    grid or SLIC close-ups.
  - Labels lean toward what was suggested: people mostly tap chips. Plates
    labeled independently are needed to prove a gain (see the design doc's
    Measurement section).
  - A scan links to a meal only if it started from an empty cart and the meal
    was saved and ranked.
- Privacy rules that bind any training use:
  - Vectors are saved only while the user's "Share scan data for model
    improvement" setting is on (default on, in the settings menu). Turning it off
    deletes their vectors.
  - Scans (and their vectors, by cascade) are deleted after **90 days** by a cron
    job. Don't copy vectors out to keep them past that or past an opt-out; train
    on what's there at the time and store only weights.
  - Tables are service-role only ("authorized project analysts only").
- **Posted meal photos** (`meals` + `meal_dishes`, `meal-photos` bucket) are still
  labeled data too. On 2026-12-02: 21 logged meals, 8 with photos.
- **Current counts not checked.** Run this in the Supabase SQL editor (read-only):

  ```sql
  select
    (select count(*) from meals where deleted_at is null) as meals,
    (select count(*) from meals where deleted_at is null and photo_path is not null and photo_deleted_at is null) as meals_with_photos,
    (select count(*) from plate_scans) as scans,
    (select count(*) from plate_scan_meals) as scans_linked_to_meals,
    (select count(*) from plate_scan_vectors) as scans_with_vectors,
    (select count(*) from plate_scan_vectors v join plate_scan_meals m using (scan_uuid)) as labeled_vectors;
  ```

## Plan, by stage

1. **Learn from our own scans, no training (dozens of examples).** Use the
   labeled scan vectors as photo examples: at scan time, score against the
   dish-name embeddings **and** stored examples of that dish (Tip-Adapter style).
   Needs a migration for an example store readable at scan time, a job to build
   it, and a scoring change. Users download nothing new. Serving other users'
   vectors to everyone is a wider use than the setting describes; reword the
   setting first.
2. **Fine-tune only the text half (a few hundred examples).** The phone model is
   unchanged, so there's no new download; only dish vectors are re-made. Related
   research: CoOp prompt learning, CLIP-Adapter, Tip-Adapter.
3. **Full fine-tune (thousands of photos).** Both halves on a GPU, then re-export
   the image half to ONNX `q4` and host it. Every user re-downloads about 64 MB.
   Risk of overfitting. Only worth it with an offline test that proves it helps.

### Stage 2 pipeline (rebuilt 2026-12-08)

How it works, how to run it, and its limits: `README.md` in this folder. In short:

- `export-dataset.ts` → `train.py` → `embed_tuned.py`, plus the weekly
  `.github/workflows/retrain-plate-scan.yml` and an `embed-tuned` job in
  `embed-dishes.yml`.
- Migration `20261208120000_plate_scan_training.sql`: `plate_scan_models`, the
  private `plate-scan-models` bucket and `write_tuned_dish_embeddings`. Not
  pushed; push it from `main` after merge.
- App side: off unless `NEXT_PUBLIC_PLATE_SCAN_TUNED=1` (then `fetchEmbeddings`
  prefers `TUNED_MODEL` vectors only when they cover the whole tab). Scans log
  which model they used.
- Trains from 30 labeled meals (was 150), then needs 10 new per run. Scores by
  5-fold cross-validation over whole days instead of a newest-20% holdout.
- Examples come from posted photos, or the linked scan's vectors when there's
  no photo. `train.py` drops meals whose best raw match with anything on their
  menu is below 0.20 (`--min-match`; a starting guess, tune from real runs).
- Tested on synthetic data with a stand-in text model: both the promote and
  no-promote paths and the weights round-trip. **Never run against real data
  or real CLIP weights yet.**
- The first version (shelved in e316b01, `git show e316b01^:<path>`) needed 150
  photos and wrote straight to `dish_embeddings`.

## The learning project (next step when I come back)

Practice the stage 2 method on a public dataset first: fine-tune CLIP's **text**
half with the image half frozen.

- Where: free Google Colab (T4 GPU) or a Mac with PyTorch's `mps` device.
- Install: `pip install torch torchvision open_clip_torch`
- Data: Food-101 (`torchvision.datasets.Food101`, 101 dishes with 1,000 photos each,
  about 5 GB). Licensed for research: fine for learning, don't ship a model
  trained on it without checking the terms.
- Method:
  1. Split by **dish**: train on 80 dishes, test on 21 unseen ones. What matters is
     whether it gets better at dishes it never saw, since our menus keep adding them.
  2. Baseline: top-1 and top-5 accuracy of the original model on the unseen dishes,
     with the app's prompts (`dishPrompts` in `prompts.ts`, averaged).
  3. Freeze the image half and embed every photo once.
  4. Train the text half: AdamW, learning rate about 1e-5, weight decay 0.1, a few epochs.
  5. Re-test on the unseen dishes. Worse than baseline means overfitting: lower the
     learning rate, use fewer epochs, or freeze more layers.
  6. Reality check on our own data (scan vectors or posted photos).
- `open_clip`'s `ViT-B-32` with `pretrained="openai"` uses the same weights as the
  Xenova model the phone runs, so a frozen image half stays compatible with the app.
- The shelved `train.py` above is a working starting point for the loop
  (`--dry-run --force`, `--device mps`).

## Bringing a tuned model into the app (later)

1. Repeat the training on our own data once there's enough.
2. If unseen-dish accuracy improves, regenerate dish vectors with the tuned text
   model, either in Python in the same int8 + scale codec (`codec.ts`,
   `int8-scale-base64-v1`), or by exporting the text half to ONNX with Hugging
   Face `optimum` and pointing `scripts/plate-scan/clip.ts` at it.
3. Make tuned vectors key differently from the originals (extend `vector_key` /
   the `MODEL` tag, or bump `PROMPT_VERSION`) so old and new never mix in one scan.
   `plate_scans.model` and `prompt_version` then show which a scan used.

## Other models (if ever swapping the phone model)

- **First choice:** OpenCLIP ViT-B/32 trained on LAION-2B or DataComp-XL (MIT). Same
  size and speed as now, so nearly a drop-in. Unverified whether a Transformers.js
  ONNX copy exists; it may need converting with `optimum` and self-hosting.
- **TinyCLIP** (Microsoft, MIT): smaller and faster, somewhat less accurate.
- **SigLIP 2** base (Apache-2.0): most accurate, but about 95–100 MB, and it needs
  a scoring change.
- **CLIP ViT-B/16:** better on fine detail, but about 4× the compute per image.
- **MobileCLIP:** excluded by its license.

These are from memory, not checked against current benchmarks. A new image model
invalidates every stored scan vector (they're tagged with model and revision).

## Project rules to remember (from the repo's CLAUDE.md)

- Work on the `kyle` branch; ask before creating new branches. PRs go to `main`.
- Migrations go to the shared Supabase project only from `main` after merge.
- Commit the regenerated `packages/core/src/database.types.ts` with any migration.
- Run `npx tsc --noEmit`, `npm run lint` and `npm run build` before a PR.
- Next.js 16 `cacheComponents`: server code that reads the user calls
  `await connection()` first.
