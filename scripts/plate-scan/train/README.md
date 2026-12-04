# Plate-scan retraining pipeline

Fine-tunes OpenAI CLIP on the meal photos people post, so "Scan plate"
gets better at JHU dishes as more photos come in. It runs on its own
schedule, and a new model goes live only if it beats the current one on
photos it has never seen.

## What gets trained, and why only that

CLIP has two halves:

- **The image half** runs on the phone. It's a 64 MB download.
- **The text half** turns dish names into vectors offline (`dish_embeddings`).

The pipeline **freezes the image half** and fine-tunes only the last 2 of
the text half's 12 blocks, plus its final norm and projection. That's about
6.6M of 151M weights. This keeps three things true:

- Phones download nothing new. Only the stored dish vectors change.
- A few hundred photos can't wreck what CLIP already knows.
- The saved weights are about 13 MB and fit in Supabase Storage.

## The loop

```
logged meals with photos ──► export-dataset.ts ──► train.py ──► beats live model?
  (meals + meal_dishes)      labels, tab's           fine-tune       │yes       │no
                             candidates, photo       text half       ▼          ▼
                             vectors (phone's                   promote:     record the
                             own encoder)                       weights →    run, change
                                                                Storage,     nothing
                                                                re-embed
                                                                dishes
embed-dishes (every 3h) ──► embed_tuned.py: new or renamed dishes get tuned vectors too
```

1. **`export-dataset.ts`** reads every meal that still has its post and photo
   up (soft-deleted ones drop out on the next run). Each photo is labeled
   with the dishes logged with it. It also gets that day's tab exactly as the
   app builds it: dish candidates plus build-your-own stations.
   - Photos are encoded by the **phone's own encoder** (Transformers.js, q4),
     and only the vectors are written. No photo is stored. Python's image
     resizing drifts to about 0.93 cosine from the phone's.
2. **`train.py`** works in four steps.
   - **Gate.** It skips the run below 150 labeled photos, or with fewer than
     25 new since the last run.
   - **Split by time.** The newest 20% of photos are the test set. That
     mirrors real use: learn from the past, predict next week. The newest 15%
     of the rest picks the best epoch.
   - **Loss.** For each photo, each logged dish must outscore the tab's
     other candidates. The scoring matches `score.ts`: logit scale 100 and a
     softmax over the tab, per crop. Other dishes on the same plate don't
     count as wrong.
   - **Promote.** The run goes live only if recall@8 on the test photos gains
     at least 2 points over both the live model and the original CLIP, and
     top-1 doesn't drop. Every run, promoted or not, is a row in
     `plate_scan_models` with its scores.
3. **`embed_tuned.py`** writes tuned dish vectors to `dish_embeddings` under
   the model tag `clip-vit-b32@…+jhu`.
   - **App side.** The app (`fetchEmbeddings`) uses them when every dish on
     the tab has one, otherwise the original ones, so the two kinds never
     mix in one scan.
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
  `--epochs`, `--lr`, `--batch`, and `--device mps` for a Mac's GPU.
- **Speed.** It runs fine on a laptop CPU. It caches nothing between runs
  except the downloaded CLIP weights.
- **In CI.** The GitHub Action **Retrain plate scan** runs Mondays, and can
  also be started by hand with the same two switches.

## Things to know

- **Today there are 5 usable photos**, against 150 needed. The scheduled job
  will report "Skipped" until people post more. With `--force` you can watch
  the loss go down, but test scores on 1 photo are noise.
- **Lookalike grouping is skipped in the scores** (`groupLookalikes`), so
  recall here runs a little below the app's. Every model is scored the same
  way, so comparisons hold. For a final check, run `scripts/eval-plate-scan.ts`.
- **Station vectors** (`stations.json`) stay as the original CLIP's. They're
  in every softmax during training, so the tuned dish vectors learn to
  compete with them. They don't drift apart.
- **Changing the base model or prompts** (`MODEL`, `PROMPT_VERSION`) starts
  the history fresh: runs are keyed by both.
- **Privacy.** It trains on posted meal photos. A deleted photo or post is
  left out of every later run. Weights trained earlier aren't un-trained, but
  they store no photos. Mention this use in the privacy policy before launch.
- **Set up once:**
  - push `supabase/migrations/20261205120000_plate_scan_training.sql`
    (from `main`, after merge);
  - the workflow uses the same `NEXT_PUBLIC_SUPABASE_URL` variable and
    `SUPABASE_SECRET_KEY` secret as **Embed dishes**.
