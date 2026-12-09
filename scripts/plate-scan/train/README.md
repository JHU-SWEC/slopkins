# Plate-scan retraining pipeline

Fine-tunes OpenAI CLIP on the meals people log, so "Scan plate" gets better at
JHU dishes as more meals come in. It runs on its own schedule, starts once
there are **30 labeled meals**, and a new model goes live only if it beats the
current one on meals it was never trained on.

## What gets trained, and why only that

CLIP has two halves:

- **The image half** runs on the phone. It's a 64 MB download.
- **The text half** turns dish names into vectors offline (`dish_embeddings`).

The pipeline **freezes the image half** and fine-tunes only the last 2 of the
text half's 12 blocks, plus its final norm and projection: about 6.6M of 151M
weights. This keeps three things true:

- Phones download nothing new. Only the stored dish vectors change.
- A few dozen meals can't wreck what CLIP already knows.
- The saved weights are about 13 MB and fit in Supabase Storage.

## The loop

```
logged meals ──► export-dataset.ts ──► train.py ──► beats live model?
 (meals +         labels, the tab's     fine-tune     │yes        │no
  meal_dishes)    candidates, image     text half     ▼           ▼
                  vectors                         promote:      record the
                                                  weights →     run, change
                                                  Storage,      nothing
                                                  re-embed
                                                  dishes
embed-dishes (every 3h) ──► embed_tuned.py: new or renamed dishes get tuned vectors too
```

1. **`export-dataset.ts`** makes one example per meal that's still up, labeled
   with the dishes logged with it, plus that day's tab exactly as the app
   builds it (dish candidates and build-your-own stations). Image vectors come
   from, in order of preference:
   - **the posted photo**, cut into the phone's crops (overview, grid and
     color-region close-ups) and run through the **phone's own encoder**
     (Transformers.js, q4). Python's image resizing drifts to about 0.93
     cosine from the phone's, so Python never sees an image.
   - **the scan that started the meal**, if its owner shares scan data
     (`plate_scan_vectors`: the two overview crops the phone computed).

   Only vectors are written; no photo is stored.
2. **`train.py`**:
   - **Filter.** Drops meals whose photo matches nothing on that day's menu:
     every candidate's raw similarity (by the untrained model, before softmax)
     is below 0.20. That catches photos with no food or food from elsewhere.
     It deliberately doesn't use the softmax percentages: a clear photo the
     model can't place between two lookalikes looks unsure there, and those
     are the photos training learns most from. The run prints the spread of
     scores and each dropped meal's id, so you can check them in the app and
     tune `--min-match` (0 keeps everything).
   - **Gate.** Skips the run below 30 usable labeled meals, or with fewer than
     10 new since the last run.
   - **Cross-validation.** The meals are split into 5 blocks of whole days (a
     day's menu never lands on both sides). Each block is scored by a model
     trained on the other four, and the scores are pooled, so every meal is
     tested once by a model that never saw it. At 30 meals a plain "newest
     20%" test would be 6 meals, where one plate moves recall by 15 points.
   - **How long to train.** Cross-validation scores 0 to 10 epochs. The
     choice uses the average of each epoch count and its neighbours, so one
     lucky epoch doesn't decide it. The shipped model then trains on every
     meal for that many epochs.
   - **Loss.** For each meal, each logged dish must outscore the tab's other
     candidates, scored like `score.ts`: logit scale 100, a softmax per crop,
     overview crops averaged, the best close-up at half weight, and a boost
     for mains. Other dishes on the same plate don't count as wrong.
   - **Promote.** The run goes live only if all of these hold:
     - its pooled recall@8 beats both the live model and the original CLIP
       by at least 2 points;
     - top-1 doesn't drop;
     - more meals got better than got worse.

     Every run, promoted or not, is a row in `plate_scan_models` with its
     scores.
3. **`embed_tuned.py`** writes tuned dish vectors to `dish_embeddings` under
   the model tag `clip-vit-b32@…+jhu`, through `write_tuned_dish_embeddings`
   (direct writes are revoked).
   - **App side, behind a switch.** Phones use tuned vectors only when
     `NEXT_PUBLIC_PLATE_SCAN_TUNED=1` is set in Vercel (read at build time, so
     changing it needs a redeploy). It's **off by default**. Off, the scanner
     makes the same query as before tuning existed, so the pipeline can train
     and promote models without changing what anyone sees. Turning it off is
     the rollback.
   - **When it's on,** `fetchEmbeddings` in `features/plate-scan/client.ts`
     uses tuned vectors only when every dish on the tab has a current one
     (same name). Otherwise it uses the original ones, so the two kinds never
     mix in one scan. Each scan then downloads both kinds of dish vector
     (about 0.7 KB per dish each) and decodes only the one it uses.
   - **Logging.** `plate_scans.model` records which kind each scan used. To
     find which run that was, match `plate_scans.created_at` against
     `plate_scan_models.promoted_at`.

## Run it yourself

From the repo root, with `.env.local` loaded (`set -a; source .env.local; set +a`):

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install torch==2.8.0 torchvision==0.23.0   # Linux: add --index-url https://download.pytorch.org/whl/cpu
pip install -r scripts/plate-scan/train/requirements.txt

npx tsx scripts/plate-scan/train/export-dataset.ts             # → scripts/plate-scan-data/train/
python scripts/plate-scan/train/train.py --dry-run --force     # trains, prints scores, saves nothing
```

- **Flags.** `--dry-run` writes only to `scripts/plate-scan-data/train/`
  (`report.md`, `tuned.pt`). `--force` ignores the data thresholds. Also
  `--epochs` (most to try), `--folds`, `--lr`, `--batch`, `--min-match`, and
  `--device mps` for a Mac's GPU.
- **Speed.** Cross-validation trains 5 models plus the final one. At a few
  dozen meals that takes minutes on a laptop CPU.
- **In CI.** The GitHub Action **Retrain plate scan** runs Mondays at 10:45
  UTC, between two menu syncs (both take the same database lock), and can
  also be started by hand with the same two switches. **Sync menus and embed
  dishes** runs `embed_tuned.py` after each embedding run, once a model has
  been promoted.

## Things to know

- **30 meals is a low bar.** Cross-validation makes 30 usable, but differences
  of a few points are still noise. The promotion rules are the guard. Expect
  early runs to report "Not promoted"; that's the pipeline working.
- **The live model is compared on meals it trained on**, which flatters it. A
  new model has to beat it anyway, so promotion errs toward keeping what's live.
- **What's left out of the scores:** lookalike grouping, the family dropdowns
  and the Nature Bar's per-item vectors. Recall here runs a little below the
  app's, but every model is scored the same way. For a final check, run
  `scripts/eval-plate-scan.ts`.
- **Which meals count:**
  - FFC and Nolan's meal tabs only. BLC, Levering and Student Center meals are
    skipped for now, and tuned vectors are written only for Nutrislice
    dishes.
  - Scan-only examples have two overview crops, not the close-ups, so they
    teach less about side dishes.
- **Station vectors** (`stations.json`) stay as the original CLIP's. They're in
  every softmax during training, so the tuned dish vectors learn to compete
  with them.
- **Changing the base model or prompts** (`MODEL`, `PROMPT_VERSION`) starts
  the history fresh: runs are keyed by both.
- **During a promotion,** tuned rows are rewritten in batches. A scan in that
  window can mix the previous run's and the new run's vectors; it's harmless
  and lasts about a minute.
- **Privacy.**
  - Training reads posted meal photos and scan vectors from people with "Share
    scan data for model improvement" on.
  - Each run reads what's there at the time: deleted posts and photos, scans
    past their 90-day expiry, and vectors deleted by turning sharing off are
    left out. Weights trained earlier aren't un-trained, but they store no
    photos or vectors.
  - Mention the use of posted photos in the privacy policy before this goes live.
- **Set up once** (from `main`, after merge):
  - push `supabase/migrations/20261208120000_plate_scan_training.sql`;
  - the workflows use the same `NEXT_PUBLIC_SUPABASE_URL` variable and
    `SUPABASE_SECRET_KEY` secret as **Sync menus and embed dishes**;
  - once a run is promoted and its report looks right, set
    `NEXT_PUBLIC_PLATE_SCAN_TUNED=1` and redeploy. Compare recall from
    `plate_scans` (the `model` column) before and after.

  Until the migration is pushed, the weekly run reports "Skipped" instead of
  failing.
