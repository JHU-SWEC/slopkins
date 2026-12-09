# Food Recognition – Design Doc

## Overview

Let a user photograph their plate and have Slopkins suggest the dishes on it, from the menu of the dining hall and meal they're logging, for the user to tap. Logging today means scrolling a long menu and finding each item yourself; a scan turns that into one photo and a quick review.

The work is split in two:

- **Phase 1 (build now):** from a photo, suggest likely dishes from that meal's menu as tap-to-add chips, **entirely on the phone**. Nothing is selected without a tap. No portion sizes or macros: users set quantities with the existing +/− serving controls in the cart.
- **Phase 1.5 (next):** rank each build-your-own bar's items against the same photo, so a station chip opens its likely parts first, and save which chips and items the user taps.
- **Phase 2 (deferred):** splitting the plate into regions (SAM), portion estimates in grams (plate detection, tilt gating, category curves), and a trained classifier.

### Why on-device

- **No running cost.** Recognition runs in the user's browser, so there's no paid API and no server compute.
- **Nothing to abuse.** There's no recognition endpoint for anyone to call in a loop. The only server pieces are static model files and a read-only list of dish embeddings, the same kind of read the menu page already makes.
- **Recognition runs on the phone.** **Use as meal photo** is checked by default. Uncheck it before taking or choosing a photo to skip the automatic upload after a successful scan.
- **Phase 1.5 telemetry:** explain before scanning that suggestion and interaction records can be linked to the saved meal. Ask separately before uploading photo-derived vectors for model development.

The trade-offs are a one-time download on the first scan (about 68–93 MB depending on the model file, then cached), a few seconds of processing on the phone, and lower accuracy than a large hosted model. Because of that, Phase 1 only **suggests** dishes; the user taps the right ones.

---

## Phase 1: Suggested dishes from a photo, on-device

Phase 1 was trimmed after design reviews; region splitting moved to Phase 2.

Real menus (12 menu-weeks, FFC and Nolan's, weeks of 2026-11-29 and 2026-12-06) have 81–184 unique dishes per tab. Many of them are build-your-own station parts (salad, deli, omelet, bagel and bowl bars) or toppings. On these menus, auto-selection would rarely be right. So Phase 1 **suggests** a short row of chips, and the user taps the right ones.

### Goals

- From one photo, show up to 8 likely choices from the selected hall's menu for the selected meal, so the user taps instead of scrolling.
- Nothing is selected without a tap.
- Everything after the menu (cart, Log & rank, `/rank`, saving) stays the same.
- Free to run. No server endpoint does work per request.

### Non-goals

- Region splitting, outlines, auto-selection, tap-to-identify (Phase 2).
- Portion size, grams or macros.
- Levering kitchens (they have no meal tabs).

### Phase 1 status and launch (Dec 3)

Phase 1 is merged into `main`. PRs #52–#54 added the shared modules and evaluator, the data and embedding job, and the scanner UI. PRs #56 and #57 added menu search in the suggestions panel and made the scan button and first-download notice more prominent. PR #58 added failure diagnostics and is merged into `origin/main`. Browser verification of those diagnostics is still pending in the worknote.

- **Rollout:** enable `NEXT_PUBLIC_PLATE_SCAN=1` (§0) in Production and Preview for signed-in users. Verify the live setting and redeploy wherever it changes.
- **Measurement:** successful scans attempt to save the chips shown to `plate_scans` (§1), without the photo. Comparing them with meals logged afterward can estimate recall@8 on real plates.
- **Offline evaluation:** `scripts/eval-plate-scan.ts` remains available when labeled photos are collected. The thresholds below describe the original evaluation design and are optional for this rollout.

### Go/no-go (optional offline test)

Suggestions only help if they beat what the menu already shows without a photo. An **offline test** on a laptop can check that from labeled photos.

**Photos and labels**
- 30–40 photos of real FFC and Nolan's plates, spread over as many meals as possible.
- Each is labeled with its hall, menu, date and the dishes on it. `scripts/print-menu.ts` prints a day's menu with food ids, which makes the ids easy to look up.

**What counts**
- **Not counted:** labels from skipped stations.
- **Dropped by the condiment/topping rule:** still counted, as misses for both the scanner and the baseline. That doesn't change the gain, but it keeps recall honest and makes wrong drops visible.
- **Composite stations:** all labels from one composite station (e.g. lettuce, tomato and ranch from Salad Bar) count as **one unit**. That unit is found if its station chip is shown.
- **Any other label:** found if it's in a shown dish chip's `ids`. This headline metric counts the leading suggestion only. Expandable options are available to the user but do not count toward that metric.
- **Excluded:** photos with no countable unit, and photos from station-only tabs (Nolan's weekend breakfast, where scanner and baseline are identical and Scan plate is hidden anyway).
- **Decision photos:** photos with at least one label in the `ids` of `dishCandidates()` output (rules 1, 3 and 4: before grouping, so the set is the same for every configuration). That excludes hot-line labels that are dropped condiments, which neither side can win. A photo can beat the baseline only here, and the decision uses only these.
- **Lookalikes:** a label whose group is shown through a different member counts as a miss, for the scanner and the baseline alike.
- **At least 25 decision photos.** Fewer by Dec 3 counts as no-go.

**Metric:** recall@8, the share of a photo's units found among its chips, averaged over photos.

**Baseline (no photo):** the first 8 entries of what the menu page shows today without a photo, built from the same candidates:
- the tab's station candidates;
- then its dish groups that contain at least one `isMain` member, each shown as its first member in menu order, in menu order.

That's the Mains section as it looks before launch: it sorts by community score (`menu-picker.tsx:185-187`), and there are no real scores yet (only test posts), so mains keep menu order. No data export is needed. Once real scores exist, the baseline could sort by them instead.

**Same pipeline for both:** the baseline uses the same `buildCandidates()` output as the scanner, including lookalike grouping; a group's other members don't count.

**Decision rule, fixed in advance**
- **One primary configuration decides:** `VISION_DTYPE = "q4"`, `PRIOR_MAIN = log 1.5`, `GROUP_COS = 0.9`.
- **Pass if both hold, on the decision photos:**
  - its recall@8 is ≥ 0.6;
  - its mean **paired** gain over the baseline (scanner minus baseline, per photo) is ≥ 0.2.
- **Other configurations are exploratory.** They may change the shipped setting only if they don't lower the primary result, and they never decide pass or fail.
- **Why that subset:** the baseline always shows every composite station (6 of its 8 slots at FFC), so a build-your-own-only plate can't show a gain. Deciding on all photos would make the result depend on the photo mix.
- **Also reported, as context:** the same numbers on all photos.

With about 25–35 decision photos clustered in about 6 meals, the standard error is about ±0.07, so a gain under 0.2 isn't convincing.

### User flow (happy path)

1. Signed in, on today's menu for a meal tab (e.g. FFC · Lunch), the user sees **Scan plate** above the search box. Only the button's small script has loaded; there's no model, worker or embeddings yet.
2. They tap **Scan plate**. A small panel offers **Take photo** and **Choose photo** (the same two inputs as the meal photo).
   - **First time on this phone** (the model isn't in the browser's cache), the panel also says "First scan downloads about N MB once. Wi-Fi recommended." N is the measured size of the chosen model file.
3. They take or choose the photo. **The model only loads after that, and the worker is shut down as soon as the chips appear.** So the scan camera never opens while a big model is in memory; iOS Safari may reload memory-heavy tabs while the camera is open. Opening **Review meal** during a scan cancels the scan (§6), so the meal-photo camera can't either. A second scan reloads the model from the browser's cache. ORT session creation alone took 100–210 ms on a desktop. The full warm reload on a phone hasn't been measured yet: cache read of about 64 MB, WASM compile, and session creation.
4. **Loading:**
   - First time: a spinner with the MB figure and **Cancel**.
   - Later: "Processing…" for a few seconds, also with **Cancel**.
   - **Cancel** stops the work, discards the photo and returns to idle. A partial download is simply fetched again next time.
   - The browser reads this tab's dish embeddings at the same time.
   - If the browser later clears its cache, the first-time note simply shows again.
5. A **"Suggested from your photo"** row appears above the search box: a thumbnail, up to 8 chips, **Scan again** and ×. Scan again opens the same Take/Choose choice without leaving the row.
   - **Dish chip** (e.g. "Hamburger"):
     - It shows as selected if any of its `ids` (the same dish listed more than once) is in the cart.
     - Tapping it when selected removes those ids.
     - Tapping it when not selected adds its first id at 1 serving, the same as ticking that box.
   - **Alternates:** a dish chip with lookalikes shows a small, non-tappable subtitle, e.g. "or Turkey Burger", so the user knows to look in the list.
   - **Station chip** (e.g. "Salad Bar"): a tap fills the menu's existing search box with the station name, so the list narrows to that station and the user ticks the parts. The search already matches station names (`menu-picker.tsx:162`).
   - **Add from menu** searches the current meal from inside the suggestions panel so the user can add dishes the scan missed.
   - **Use as meal photo:** if checked before the scan, a successful scan starts the existing meal-photo upload. If unchecked, the user can still attach the photo from the suggestions panel. Review meal lets users remove or replace it before posting.
6. **Review meal → Log & rank** works exactly as today.

**When the row goes away:**
- × closes it.
- Switching meal tab clears it (`ScanPlate` is keyed by tab).
- Switching day clears it (`MenuPicker` is keyed by date).
- Leaving the page (e.g. Log & rank) clears it. Coming back shows the menu with no row and no error (see §6, Lifetime).

**Scan plate is hidden when:**
- the user is signed out;
- the day isn't today;
- the menu failed to load;
- the tab is a Levering kitchen, or has no dish candidates (e.g. Nolan's weekend breakfast, which is all build-your-own stations);
- the on/off switch is off.

When tapped, the tab may turn out to have **no** stored embeddings. Then the scanner says "Scanning isn't ready for this menu yet". If only **some** dishes are missing (added since the last job run), the rest still work.

### Photo compatibility and scan failures

- **iPhone HEIC compatibility.** The reported iPhone scanner failure is the scanner case to investigate under the [HEIC entry in the TODO](todo.md#slopkins-to-do). Chrome, Edge, and Firefox can fail to decode iPhone HEIC photos. The meal-photo picker checks the file bytes, including files mislabeled as JPEG, and asks for JPEG or PNG when it cannot convert the file. Safari can convert HEIC. Cross-browser HEIC decoding remains deferred.
- **Scanner path.** The scanner decodes the input with `createImageBitmap` before the meal-photo picker is involved. A decode failure prompts the user to try another photo or a JPEG or PNG. When a successful scan is used as the meal photo, the original file goes through the picker’s compatibility checks. The reported scanner failure has yet to be reproduced with the original photo and browser.
- **Diagnostics (PR #58).** A failed scan shows a user-facing message and technical details when available. To verify the HEIC issue, scan a known HEIC photo and a JPEG copy in the same browser and capture the failed step and browser error. A failure at **Reading the photo** for the HEIC file would help isolate decoding. The scanner can also report a page reload during a scan, which can indicate memory pressure.

### Models

Only **CLIP ViT-B/32** (`Xenova/clip-vit-base-patch32`, MIT, revision `6b7c523703ae26e39be4b03774966f8571c7f523`, pinned by full sha everywhere). The **image** half runs on the phone; the **text** half runs on a laptop or in CI.

| Phone download | Raw | Over the wire |
|---|---|---|
| CLIP image encoder **`q4`** (`vision_model_q4.onnx`) | 63,642,858 B | about 64 MB (from Hugging Face) |
| *or* **`q8`** (`vision_model_quantized.onnx`) | 89,117,001 B | about 89 MB |
| ONNX Runtime **plain** WASM build (`ort-wasm-simd-threaded.wasm` + `.mjs`), **self-hosted** under `/ort/<version>/` | 14,264,838 B | 2.3 MB brotli / 3.7 MB gzip (measure Vercel's in PR 1) |
| Worker chunk (Transformers.js + ORT JS), bundled by Turbopack | about 0.56 MB | about 0.17 MB |

- **`q4` vs `q8`:** `q4` is the primary choice, a smaller download. On a desktop (Node, single-threaded WASM, batch 2), `q8` ran in about 403 ms and `q4` in about 519 ms. Phone timing confirms or switches.
  - **Not `q4f16`:** it computes in fp16, and the WASM backend has few fp16 kernels.
- **Runtime:** WASM, single-threaded, no COOP/COEP (that would be an app-wide header change for one feature).
  - **Plain build:** about half the size of the default asyncify build, which only WebGPU needs.
  - **`wasmPaths`:** set `env.backends.onnx.wasm.wasmPaths` to a **copy** of an object `{ mjs, wasm }`. With the object form, Transformers.js also caches the WASM. Transformers.js later overwrites `.mjs` with a blob URL, so never pass the shared constant itself.
  - **No unused asyncify file:** Transformers.js imports `onnxruntime-web/webgpu`, whose bundle references the 26.9 MB asyncify WASM. `next.config.ts` aliases it away (§3).
- **Hosting:**
  - **Model files** come from Hugging Face at the pinned sha: data, not code.
  - **All code** (Transformers.js, the ORT JS and WASM) comes from our own deployment. There are no runtime CDN imports.
- **Caching:** Transformers.js stores model files and the WASM in the Cache API (`transformers-cache`), about 80 MB with `q4`.
  - **First-time check:** the page uses `caches.open("transformers-cache")` and `match` on `https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/<full sha>/onnx/vision_model_q4.onnx`.
  - **Persistence:** the page (`StorageManager.persist()` is window-only) calls `navigator.storage.persist()` once. Safari may still clear it after about 7 days without a visit.
  - **The cache is per origin:** each Vercel preview URL re-downloads. That's why phone tests use one stable URL (§9).
- **Why not others:**
  - **MobileCLIP:** Apple's research-only model license (`LICENSE_MODELS`, lines 22–28) excludes "use in any… product or service".
  - **SigLIP and SigLIP2:** 95–100 MB image encoders.
  - **OWL-ViT:** about 155 MB.
  - **Food-101 classifiers:** fixed labels that don't match our menus.

### Candidates (`features/plate-scan/candidates.ts`)

Built from the active tab's `MenuDish[]` (stations are correct since PR #46):

1. **Skip stations:** `Beverages`, `Cereal Bar`, `Toppings Bar`.
2. **Composite stations each become one station candidate,** with one or more prompts whose vectors are averaged. Their items aren't separate candidates.

   | Station | Where | Prompts |
   |---|---|---|
   | Salad Bar | FFC, Nolan's | "a salad" |
   | Deli Bar | FFC | "a deli sandwich" |
   | Bagel Bar | FFC, Nolan's | "a bagel", "a sandwich" (Nolan's sandwiches come from here) |
   | Omelet Bar | FFC, Nolan's | "an omelet", "a rice bowl with vegetables", "a bowl of pasta" (at lunch and dinner it holds rice, tofu, kimchi, penne, lo mein) |
   | BYOB | Nolan's | "a rice bowl with toppings" (88–89 items, incl. Butter Chicken, Beef Bulgogi) |
   | Waffle Bar | FFC, Nolan's | "waffles" |
   | Nature Bar | FFC, Nolan's | "a bowl of fruit", "yogurt with granola" |
   | Blue Jay Bar, **breakfast only** | Nolan's | "a bowl of oatmeal", "grits" (an oatmeal and grits topping bar; at lunch and dinner it's a hot line) |
3. **Drop condiments and toppings** among the remaining dishes. A name is dropped if any of these match:
   - **It ends in a condiment word and contains no "and" or "with":** `/^(?!.*\b(and|with)\b).*\b(Dressing|Sauce|Syrup|Ketchup|Mustard|Mayo(nnaise)?|Salsa( Verde)?|Chutney|Gravy|Butter|Crackers|Sprinkles|Topping|Vinaigrette|Crema|Relish|Compote|Marinade|Chimichurri)$/i`.
   - **It's an exact topping name:** Brown Sugar, Cinnamon, Sour Cream, Guacamole, Flour Tortilla, Yellow Corn Tortilla, Kimchi, Carrot Sticks, Celery Sticks, Pickled Red Onion, Shredded Iceberg Lettuce, Shredded Cheddar and Monterey Jack Cheese.
   - There's no general "Shredded/Sliced/Diced" rule: it would drop "Shredded Hashbrowns", a real side.
4. **Merge same-name dishes:**
   - Names are normalized: size tokens (`/\b\d+ ?IN\b/`) removed first, then lowercase, punctuation and hyphens to spaces, spaces collapsed.
   - Tags like "Halal" are **kept**, so "Halal Turkey Bacon" never merges with "Turkey Bacon" and adds the wrong one on tap.
   - Dishes with the same normalized name become one candidate whose `ids` holds them all, de-duplicated. It's `isMain` if any of them is.
   - This only happens about 6 times across 84 menu-days. In each case it's the same food id listed at two stations (e.g. Basmati Rice at Root and Classics).
5. **Group lookalikes** (only to reduce repeats):
   - **Dish** candidates whose text-vector cosine is above `GROUP_COS` (0.9) are linked into connected groups. Sausage variants ending in sausage, links, or patties also share one group. Stations stay separate. `buildCandidates` returns groups; each member keeps its own `ids`, `label`, `isMain` and vector.
   - **Scanner:** every member is a separate entry in the softmax. Each group takes one slot and uses its highest-scoring member as its label. The expanded row lets diners select one or several members independently.
   - **Baseline:** each group is shown as its first member in menu order.
   - Measured at 0.9: FFC Lunch 12-01 groups Hamburger with Turkey Burger, and Indian Style Basmati Rice with Basmati Rice. Black Bean and Plant Based burgers stay separate.

**`names.ts` unit tests** (names from the real menus, outside composite stations):
- **Must keep:** "Shredded Hashbrowns", "Cavatappi Pasta and Bolognese Sauce", "Penne Pasta and Alfredo Sauce", "Butter Chicken Pizza", "Buttered Egg Noodles", "Buttermilk Pancakes", "Buttermilk Biscuits", "Butternut Squash Soup", "Butter Pecan Ice Cream", "Red Velvet Cake with Cream Cheese Frosting", "Strawberry and Cream Cheese French Toast", "Macaroni Pasta and Vegan Cheese Sauce".
- **Must drop:** "Ranch Dressing", "Sausage Gravy", "Caramel Sauce", "Tartar Sauce", "Beef Pan Sauce", "Chipotle Mayo", "Salsa Verde", "Medium Salsa", "Lime Crema", "Roasted Tomato Vinaigrette", "Blueberry Compote", "Grilled Flank Steak Marinade", "Chimichurri", "Saltine Crackers", "Shredded Iceberg Lettuce", "Sour Cream", "Guacamole", "Flour Tortilla".

Across all 84 menu-days, these rules drop 45 names and none wrongly.

The job's report (§3) lists every kept and dropped name each run, so new misses show up.

**Measured candidates per tab** (dishes + stations, before grouping):

| Tab | Candidates |
|---|---|
| FFC Lunch/Dinner | 32–40 + 6 |
| FFC Breakfast | 8–12 + 6 |
| Nolan's Lunch/Dinner | 25–29 + 5–6 |
| Nolan's Breakfast, weekdays | 10–12 + 6 |
| Nolan's Breakfast, weekends | 0 + 3–4 (station chips only; Scan plate hidden) |

**Known limit:** a build-your-own plate gets one station chip, not its parts. That's still one tap to the right station instead of scrolling. Phase 1.5 ranks the station's parts.

### Scoring

The worker runs this, and the eval script runs the same shared code.

1. **Prepare the photo** (page side): `createImageBitmap(file, { imageOrientation: "from-image" })`, long side 768 px, transferred to the worker.
2. **Make six crops, each padded to a square** with gray `rgb(128,128,128)`:
   - the whole photo and its center 60%;
   - four overlapping 56%-width and 56%-height tiles arranged in a 2×2 grid.

   CLIP's processor resizes the short side to 224 and center-crops, which would cut off the sides of a non-square crop. The rectangles and padding come from `crops.ts`.
3. **Embed** in batches of two and L2-normalize.
4. **Per crop:** `p = softmax(100 · cos(crop, candidate))` over all candidates. 100 is OpenAI CLIP's logit scale.
5. **Score:** `log(max(mean overview p, 0.5 × strongest tile p)) + PRIOR_MAIN · isMain`. Station candidates count as `isMain`.
   - There's no popularity prior: it would outweigh the image, because the gaps between top candidates are small, and it would reinforce itself.
6. **Rank groups by their best member, then show up to eight groups.** Keep the other members inside the expandable option row.

### Dish embeddings: off the phone, free

- **Table `dish_embeddings`** (§1): `nutrislice_food_id`, `model`, `prompt_version`, `name`, `embedding` (base64 of 512 int8 values), `scale`.
  - It isn't a foreign key to `dishes`, so ranking tables are never touched.
  - Signed-in users read it; only the secret key writes.
- **Station prompt vectors:** `features/plate-scan/stations.json`, committed, generated by `embed-dishes.ts --stations`.
- **Menu parsing is shared, not duplicated.** The pure parsing code moves from `lib/menus.ts` into `lib/menu-parse.ts` (listed in §2). `lib/menus.ts` imports it back and behaves exactly the same, and the scripts can import it too. A second parser would risk the station bug that PR #46 just fixed.
- **Job:** `.github/workflows/embed-dishes.yml` runs `scripts/embed-dishes.ts` **every 3 hours** and on demand. The repo is public, so Actions minutes are free. Each run takes about a minute (12 menu-weeks of 2.6–4.8 MB, and about 1,023 dishes in fp32).
  1. Fetch this week's and next week's Nutrislice weeks for every FFC and Nolan's meal menu, each in its own try/catch, and parse them with `lib/menu-parse.ts`.
  2. **Re-embed every dish:** average the embeddings of `a photo of {name}, a type of food.` and `a photo of {name} on a plate.` (fp32), then L2-normalize. Re-embedding everything means renames and prompt changes need no bookkeeping.
  3. Quantize to int8 with a per-vector scale, then upsert.
  4. **Report:** stations not in `names.ts`, each composite station's items, and every kept and dropped name.
- **Local mode:** `embed-dishes.ts --out <dir>` writes, without Supabase:
  - `embeddings.json`;
  - `menus/<hall>/<menuTypeSlug>/<date>.json`, holding `MenuDish[]` (id, name, station, `isMain`) for each day.

  The offline test reads these, so the go/no-go doesn't wait for the table.
- **Read path:** on tap, the browser asks only for the tab's **dish candidates'** ids (30–40 measured; no cap, nothing slices the list), using the existing browser client: `.from("dish_embeddings").select("nutrislice_food_id, embedding, scale").in("nutrislice_food_id", ids).eq("model", MODEL).eq("prompt_version", PROMPT_VERSION)`. That's about 0.4 KB of URL and about 35 KB of data. There's no new route.

### Reuse across recurring menus

The menu observation is that **80% or more of dishes appear at least six days a week**. Before estimating savings, check this across recent FFC and Nolan's menus and count distinct service dates per dish. Track separately how often the Nutrislice ID changes for the same dish and how often the same embedding can be reused.

- **Start with the embedding job.** Keep fetching current menus on the existing schedule. Cache vectors by the exact generated text prompts, pinned text model revision, and encoding version. Embed only missing keys and upsert an ID-to-vector row when an ID is new or its prompt changed. A recurring dish with a new Nutrislice ID can reuse the vector while keeping the current ID for selection. This saves text inference and unnecessary writes without changing the scanner's current read API.
- **Cache repeated reads if they matter.** A bounded browser cache for versioned dish vectors could reuse common items across meal tabs and repeat visits, including Phase 1.5 station reads. Fetch misses in batches. Measure cache hit rate, bytes transferred, and suggestion latency before adding persistent cache infrastructure.
- **Keep today's menu as the candidate list.** Reuse vectors across days, then rank only the current hall and meal's items with their current station and food IDs. Daily specials stay eligible, and an item that ran out or rotated off the menu stays out when the menu data reflects that change. Recurrence alone adds no ranking boost and saves no phone-side image inference.
- **Collect evaluation plates across the menu mix.** Recurring dishes make it easier to collect independently labeled examples across different days. Track results for frequent dishes and specials separately so repeated items do not dominate the recall result.

### Technical implementation

Line numbers refer to `main` at `f3cec23`. Everything new lives under `features/plate-scan/` unless noted.

#### 0. Feature flag

- **File:** `features/plate-scan/flag.ts`: `export const plateScanEnabled = process.env.NEXT_PUBLIC_PLATE_SCAN === "1"`.
- **Vercel:** `1` in Production and Preview. It's only an off switch: set `0` and redeploy to hide Scan plate.
- **Changing it needs a redeploy:** `NEXT_PUBLIC_` values are fixed at build time.

#### 1. Migration: `supabase/migrations/20261202120000_plate_scan.sql` (new)

- **`dish_embeddings`:** CLIP text embeddings, keyed by `(nutrislice_food_id, model, prompt_version)`, with `name`, `embedding` (base64 of 512 int8 values), `scale` and `updated_at`. Signed-in users can select; only the secret key writes.
- **`plate_scans`:** one row per scan: `user_id` (defaults to `auth.uid()`), `dining_hall_slug`, `meal`, `served_on` (today in New York), `model`, `prompt_version`, and `chips` (a JSON array of `{ kind, ids }`, best first, under 8 KB). Users can only insert their own rows; there's no select grant, so it's read through the SQL editor.
- **Types:** `lib/supabase/database.types.ts` is updated in the same PR. It was written by hand in the generator's format, because there's no local Supabase; regenerate it after the migration is pushed to confirm.
- **Push the migration from `main` right after merge,** then run the workflow once by hand. Until the table exists, the script logs "table missing" and uploads nothing (PostgREST `PGRST205`).

**Measuring from `plate_scans`:** a scan is matched to the same user's meal with the same hall, meal and day, logged after the scan. Recall@8 is the share of that meal's dishes (by food id, with build-your-own items counted once per station) that appear in the scan's chips.

#### 2. Shared modules (new: pure, no DOM, safe in Node)

- **`lib/menu-parse.ts`:** moved unchanged out of `lib/menus.ts`:
  - the types `Nutrition`, `MenuDish` (12–42), `DishDetails`, `FullDish` (47–51), `NutrisliceWeek` (61–83) and `NutrisliceItem` (142);
  - the functions `toDishes`, `isHeader`, `toNutrition`, `toGrams`, `isMainDish`, and the constants `OZ`, `GRAMS_PER_UNIT`, `NOT_MAINS`, `MAIN_NAMES` (144–253);
  - a new `parseWeek(week)`: the per-week parse that `getWeek` does inline today (line 139). `getWeek` calls it instead.

  `lib/menus.ts` imports these back and re-exports the types, so existing imports keep working. It keeps `MenuTab`, `getWeek`, `getMenus`, `listMenus` and `getDishDetails`. Everything moved is Node-safe; `lib/menus.ts` itself isn't (`import "server-only"` throws outside Next).
- **`features/plate-scan/` modules:** import menu types from `@/lib/menu-parse`.
- **ESLint `no-restricted-imports`:** in flat config the last matching object's options replace earlier ones; they don't merge. So there's one global object, then three scoped ones. Each uses `patterns` (`["@/lib/menus", "**/lib/menus"]`) so relative imports are caught too.

  | Files | Bans |
  |---|---|
  | `features/plate-scan/**` except `worker.ts` | `@/lib/menus` and `@huggingface/transformers` |
  | `features/plate-scan/worker.ts` | `@/lib/menus` |
  | `scripts/**` | `@/lib/menus` |

  The global object bans `@huggingface/transformers` in `app/`, `features/` and `lib/`. It must come **before** the three scoped objects (or carry `ignores: ["features/plate-scan/**"]`). Placed after them, it would block `worker.ts`'s own import and drop the `@/lib/menus` ban, as tested with the installed ESLint 9.39.5.

| File | Contents |
|---|---|
| `model.ts` | `CLIP_MODEL`, `CLIP_REVISION` (full sha), `MODEL`, `VISION_DTYPE`, `ORT_VERSION`, `ORT_WASM_PATHS` (`{ mjs: "/ort/<v>/ort-wasm-simd-threaded.mjs", wasm: "/ort/<v>/ort-wasm-simd-threaded.wasm" }`) |
| `prompts.ts` | `PROMPT_VERSION`, `dishPrompts(name)`, `STATION_PROMPTS` |
| `names.ts` | `normalizeName`, `SKIP_STATIONS`, `COMPOSITE_STATIONS` (incl. breakfast-only Blue Jay Bar), `isCondiment`; `names.test.ts` runs the cases above with `node --test` via `tsx` |
| `candidates.ts` | `dishCandidates(dishes, meal)`: **dish** candidates only (rules 1, 3, 4; no stations, no vectors). `buildCandidates(dishes, meal, embeddings, stations, { groupCos })` → groups of `{ kind, ids, station?, label, isMain, vector }` members; station candidates are always groups of one. Imports only `names.ts` and types. Station vectors are passed in, never imported: `menu-picker` imports this file and would otherwise bundle about 40 KB of vectors on every dining page. `scan-plate.tsx` (the dynamic chunk) imports `stations.json` and passes it in. |
| `crops.ts` | Crop rectangles and square padding |
| `score.ts` | `suggest(groups, cropVectors, { priorMain })`: Scoring steps 4–6, returning chips `{ kind, ids, alternates, station?, label }`. The options let the eval run its grid through the same code. |

#### 3. Dependencies, build and the job

**`package.json`**
- `dependencies`: `"@huggingface/transformers": "4.3.2"` (exact).
- `devDependencies`: `tsx`, `sharp` (it's otherwise only a transitive dependency).
- `engines.node`: the same major version as Vercel's project setting. The workflow reads it with `node-version-file: package.json`, so there's one copy.
- `scripts.postinstall`: `node scripts/copy-ort.mjs`. It runs on Vercel, in Actions and locally, so `npm run dev` has the files too. The script:
  - resolves `onnxruntime-web/ort-wasm-simd-threaded.wasm` and `.mjs` through the package's exports;
  - reads the installed version from `../package.json` next to the resolved file (`onnxruntime-web/package.json` isn't exported);
  - fails if it differs from `features/plate-scan/ort.json` (`{ "version": … }`), which `model.ts` also imports for `ORT_VERSION`;
  - copies the files to `public/ort/<version>/`.
- The lockfile pins the whole tree.
- `@huggingface/transformers` is imported only by `worker.ts` and the scripts (enforced by the ESLint rules in §2). `client.ts` starts with `import "client-only"`.

**`next.config.ts`**
- Add `turbopack.resolveAlias: { "onnxruntime-web/webgpu": "./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs" }`.
- That build references no WASM file and loads its glue from `wasmPaths.mjs`. Without the alias, the 26.9 MB asyncify WASM gets emitted.
- Transformers.js touches the WebGPU part only behind a guard.

**`proxy.ts`**
- Add `ort/` to the matcher's exclusions, so the WASM files skip the Supabase session check.

**`eslint.config.mjs`**
- Add `public/ort/**` to `globalIgnores`.

**`.gitignore`**
- Add `/.cache/`, `/public/ort/`, `/scripts/plate-scan-data/`.

**Install cost**
- The package adds about 473 MB to `node_modules`, mostly `onnxruntime-node`.
- On Linux x64 (Vercel, Actions), `onnxruntime-node`'s postinstall also downloads a 236 MB CUDA package from nuget.org. A nuget outage would then fail every deploy.
- Set **`ONNXRUNTIME_NODE_INSTALL=skip`** in Vercel (all environments) and in the workflow. That skips only the CUDA download; the CPU binaries ship in the npm package.
- `onnxruntime-node` has no Intel Mac binaries, so the scripts need an Apple Silicon Mac, Linux, or CI.
- PR 1 records Vercel build time before and after, and checks `.next/static` for `.wasm` files.

**`scripts/embed-dishes.ts`**
- **Inputs:** imports `lib/halls.ts`, `lib/menu-parse.ts` and the shared modules.
- **Supabase:** a `@supabase/supabase-js` client from `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
- **Model:** `CLIPTextModelWithProjection` + `AutoTokenizer`, `dtype: "fp32"`, `env.cacheDir = ".cache/transformers"`.
- **Flags:** `--stations`, `--out <dir>`.
- **Writes:** upserts in batches of 200, and never logs the environment variables.

**`scripts/print-menu.ts`**
- `npx tsx scripts/print-menu.ts ffc lunch 2026-12-01` prints station, food id and name, for labeling.

**`.github/workflows/embed-dishes.yml`**
- **Triggers:** `schedule: cron "15 */3 * * *"` and `workflow_dispatch`.
- **Job settings:**
  - `concurrency: embed-dishes`;
  - `timeout-minutes: 15`;
  - `env`:
    - `ONNXRUNTIME_NODE_INSTALL: skip`;
    - `SUPABASE_SECRET_KEY: ${{ secrets.SUPABASE_SECRET_KEY }}`;
    - `NEXT_PUBLIC_SUPABASE_URL: ${{ vars.NEXT_PUBLIC_SUPABASE_URL }}`.
- **Steps:**
  1. checkout;
  2. `setup-node` with npm cache and `node-version-file: package.json`;
  3. `npm ci`;
  4. `actions/cache` with `path: .cache/transformers` and `key: clip-${{ hashFiles('features/plate-scan/model.ts') }}`;
  5. `npx tsx scripts/embed-dishes.ts`.

#### 4. Worker: `features/plate-scan/worker.ts` (new)

**Setup**
- Import `{ CLIPVisionModelWithProjection, AutoProcessor, RawImage, env }` from `@huggingface/transformers`. Turbopack bundles it into the worker's own chunk.
- Then set `env.backends.onnx.wasm.wasmPaths = { ...ORT_WASM_PATHS }`.

**Messages**
- **`load`:**
  - Loads the model at `CLIP_REVISION`, with `device: "wasm"` and `dtype: VISION_DTYPE`.
  - Posts `progress` with loaded and total bytes. The WASM file has no progress events, so the UI shows a spinner and the MB figure.
- **`suggest(bitmap, groups)`:**
  - Runs Scoring steps 2–6, drawing the crops on `OffscreenCanvas` via `crops.ts` and `RawImage.fromCanvas`, then calls `score.ts`'s `suggest`.
  - Returns `{ chips: Chip[] }` (`Chip` is defined in `score.ts`).

#### 5. Page-side client: `features/plate-scan/client.ts` (new)

- **Starts with `import "client-only"`.**
- **`createScanner()`:**
  - Normally creates `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })`.
  - If `window.__plateScanMock` is set (manual testing only), returns that object instead.
  - Returns `{ load, suggest, dispose }`. `dispose()` calls `terminate()` and rejects any pending promise.
- **`fetchEmbeddings(ids)`:** the Supabase read, decoded from base64 to `Int8Array`, then to `Float32Array`.
- **`isModelCached()` / `requestPersist()`:** the first-time check and the persistence request, page side.

#### 6. UI: `features/plate-scan/scan-plate.tsx` (new)

**`ScanPlate`** is loaded in `menu-picker.tsx` with `next/dynamic(() => import("@/features/plate-scan/scan-plate"), { ssr: false })`. That's a small separate chunk, loaded when the button mounts. The worker, model and embeddings load only after a photo is chosen.

- **Props:**
  - `menuTypeSlug`, `meal`, `dishes: MenuDish[]`;
  - `isPicked(ids)`, `onChip(ids)`, `onShowStation(station)`, `onUsePhoto(file)`;
  - **Cart cancels a scan:** opening Review meal calls `cancelActiveScan()` (`features/plate-scan/active-scan.ts`), which resets a scan that's downloading or processing. So the meal-photo camera in the cart never opens with the model in memory. (A tiny module rather than a prop, so no effect has to set state.)
- **States:** `idle`, `choosing` (Take or Choose, plus the first-time note), `loading` (spinner, MB, Cancel), `processing`, `suggestions`, `error` (reason and diagnostic details when available).
- **Inputs:** two hidden inputs, the same as `meal-photo-picker.tsx:122-140`.
- **Lifetime under `cacheComponents`:** a page you leave stays mounted but hidden. Effects clean up on hide and run again on show, and `useState` is kept.
  - **Worker:** the scanner lives in a ref. It's created on demand and set to `null` in the cleanup.
  - **Reset on hide:** a `useLayoutEffect` cleanup returns the component to `idle`. It drops the chips, closes the bitmap and revokes the thumbnail URL. This follows the reset-on-hide pattern in `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`.
  - **One `reset()`:** it increments a generation number, disposes the scanner, closes the bitmap, revokes the thumbnail and sets `idle`.
    - It's called by the hide/unmount cleanup (`useLayoutEffect` with `[]` deps), ×, and **Cancel**.
    - Each scan captures the generation at its start, and ignores any result or error from an older generation (e.g. `dispose()`'s rejection). So Cancel, × and coming back never land in `error`.
  - **Worker lifetime:** created per scan, after the photo is chosen; disposed as soon as chips (or an error) are shown.
    - PR 2 logs three timings per scan, from Transformers.js progress events: model-file read (`initiate` to `done`), runtime setup (`done` to `ready`: WASM fetch and compile plus session creation, which happen together inside `InferenceSession.create`) and inference.
    - **Fallback if the warm p50 misses:** keep the worker while the suggestions row is open, and dispose it on ×, on hide, on Scan again (before its camera opens) and when Review meal opens. This only speeds up repeat scans from an open row. If the miss is in the first scan of a visit (the exit metric), the choice is `q8` vs `q4` or no-go, not this fallback.
  - **Second scan:** chips and thumbnail are held in their own state, apart from the status. **Scan again** shows the Take/Choose buttons inside the row and stays in `suggestions` until a photo is actually chosen, so cancelling the camera loses nothing. After that, **Cancel** or an error clears the old chips as well. The old thumbnail is revoked when new chips replace it.
  - **Refs, not state, for `reset()`:** the generation, scanner, bitmap and thumbnail URL live in refs. The `[]`-deps cleanup would otherwise see stale first-render values.
  - **Inputs stay mounted:** the hidden `<input>`s live outside the panel that `idle` unmounts, so `input.click()` keeps the user's tap gesture.
- **Styling:** chips use `button()` from `lib/ui.tsx`.

#### 7. Edits to existing files

**`lib/menus.ts`:** move the parsing types, functions and constants listed in §2 to `lib/menu-parse.ts`, and import them back. No behavior change; check by diffing `/dining/ffc` output before and after.

**`app/(app)/dining/[slug]/page.tsx`**
- Replace the sign-in promise (53–57) with one shared `user` promise. It keeps the `.catch(() => null)`, and `savedFoodIds` chains off it.
- On `MenuPicker` (105–114), pass `canScan={plateScanEnabled && isToday && (await user) !== null}`.

**`app/(app)/dining/[slug]/menu-picker.tsx`**
- **Prop:** add `canScan?: boolean`, default `false`.
- **Chip handler:**
  ```ts
  // A dish chip's ids are the same dish listed more than once on the menu.
  function toggleChip(ids: number[]) {
    if (ids.some((id) => cart.has(id))) ids.forEach(removeItem); // existing, 126–132
    else {
      const dish = tab.dishes.find((d) => d.id === ids[0]);
      if (dish) toggle(dish); // existing, 113–120: adds at 1 serving
    }
  }
  ```
- **Render:** when `canScan && tab.meal !== null && dishCandidates(tab.dishes, tab.meal).length > 0` (from `features/plate-scan/candidates.ts`, pure and small; memoized per tab), render `<ScanPlate key={tab.menuTypeSlug} …/>` above the search box (the Review meal button calls `cancelActiveScan()` before opening the cart), with:
  - `isPicked={(ids) => ids.some((id) => cart.has(id))}`;
  - `onChip={toggleChip}`;
  - `onShowStation={setQuery}`;
  - `onUsePhoto={photo.pick}`.

No changes to `meal-cart.tsx`, `features/ranking/*`, the tour or the feed.

**Known issue, separate from this work:** `meal-photo-picker.tsx:32-34` revokes the meal-photo preview URL in an effect cleanup. Under `cacheComponents`, the thumbnail breaks after leaving and coming back. It's reported to the ranking feature's owner.

#### 8. Offline test: `scripts/eval-plate-scan.ts` (new)

- **Inputs** (all in `scripts/plate-scan-data/`, gitignored):
  - photos;
  - `labels.json` (`file → { hall, menuTypeSlug, date, items: foodId[] }`);
  - the `--out` directory (embeddings and menus);
- **Pipeline:** the same `candidates.ts`, `crops.ts` and `score.ts` on each photo's menu, through `onnxruntime-node`.
  - Photos are rotated and resized with `sharp`.
  - **Known gap:** `sharp` resizes slightly differently from a browser canvas. The phone test catches large differences.
- **Outputs:**
  - the primary configuration's recall@8, the baseline's, and the paired gain, with the decision;
  - the same split by hall and with station-only tabs separate;
  - the exploratory grid: `PRIOR_MAIN` ∈ {0, log 1.5, log 2}, `GROUP_COS` ∈ {0.86, 0.9, 0.93}, `q4` vs `q8`.

#### 9. Original schedule and remaining verification (Dec 11 deadline)

| Dates | Work | Exit |
|---|---|---|
| Dec 1–2 | **Done (PR #52):** `menu-parse.ts`, the shared modules, `print-menu.ts`, `embed-dishes.ts --out` and the optional eval script. `ONNXRUNTIME_NODE_INSTALL=skip` set in Vercel. | — |
| Dec 2–3 | **Merged (PR #53):** migration, types, `embed-dishes.ts` upload mode, and scheduled workflow. | The Dec 3 worknote records about 1,029 embedding rows. |
| Dec 3–8 | **Merged (PR #54):** worker, client, `ScanPlate`, runtime assets, and scan logging. Verify `NEXT_PUBLIC_PLATE_SCAN=1` in Production and Preview. | Run the manual checklist below on desktop and one phone. |
| Dec 9–10 | The team uses it on real meals; check `plate_scans` against logged meals, and phone speed on an iPhone 12/13 and an Android. | **First scan of a page visit**, model already cached, photo chosen to chips, at least 10 visits per device: p50 ≤ 5 s, p90 ≤ 10 s. The very first scan (download) is reported separately. No tab reload, including a second scan with **Take photo** and taking a meal photo right after a scan. The cache survives a Safari restart. A portrait photo is oriented correctly. |
| Dec 10–11 | Fix what the team finds; turn the switch off if it's not helping. | — |

**Manual checklist for PR 2** (Playwright isn't set up, and sign-in is Google-only):
- The button shows only today, signed in, on meal tabs.
- The first-time note appears.
- A dish chip toggles its box.
- A Hamburger chip doesn't show as selected when only Turkey Burger is ticked.
- A station chip filters the menu.
- **Use as meal photo** starts checked. A successful scan starts the upload when it is checked. Unchecking it skips the automatic upload, and Review meal can remove an attached photo.
- Switching tabs clears the row.
- Leaving mid-scan and pressing Back shows no row and no error, and a new scan then works.
- Cancel during download and during processing returns to idle with no error.
- Starting a second scan (Scan again), then cancelling the camera, keeps the earlier chips.
- Opening Review meal during processing cancels the scan; Take photo in the cart then works without a tab reload.
- Nolan's weekend breakfast shows no Scan plate.
- On page load, the Network panel shows no request for the worker chunk, `huggingface.co`, or `/ort/`.

**Before preview testing (outside the code)**
- **Supabase** (**Authentication → URL Configuration**): add **only the exact branch-alias URL** (e.g. `https://slopkins-git-miles-dev-<team>.vercel.app/**`).
  - **Don't use a wildcard.** `*.vercel.app`, or even `slopkins-*-<team>.vercel.app`, can be matched by someone else's Vercel project. Sign-in builds `redirectTo` from the request origin (`features/auth-social/actions.ts:20-25`), so a match would let that site receive a user's sign-in code.
- **Vercel:**
  - Deployment Protection must let testers open the branch alias.
  - Add `ONNXRUNTIME_NODE_INSTALL=skip` (all environments).

### What doesn't change

- **Ranking:** `/rank`, `logAndRankMealAction`, the feed and notifications are untouched.
- **Menus:** the menu payload and behavior are unchanged. `lib/menus.ts` only moves its parsing into `lib/menu-parse.ts`.
- **Photos:** the scanner uses the existing `useMealPhoto().pick()` when **Use as meal photo** is enabled.
- **Vercel:** no new secrets. New variables: the off switch (`NEXT_PUBLIC_PLATE_SCAN`) and `ONNXRUNTIME_NODE_INSTALL=skip`.
- **If Scan plate is hidden or fails,** logging works exactly as it does now.

### Smaller items and local evidence

The four tiles give a small item more of the encoder's input. The whole-photo and center scores still protect the wider plate context. This runs three two-image batches with the existing weights. Measure phone latency and small-item recall before assuming an improvement. Tiles are fixed and do not segment the plate. Optional vector sharing keeps the original two overview embeddings and payload format.

### Decisions

- **Scope:** suggestions only, dish chips plus station chips. Region splitting and tap-to-identify move to Phase 2.
- **Launch:** signed-in team testing behind the feature flag. Use `plate_scans` to evaluate accuracy during rollout; the offline test stays optional.
- **Model:** OpenAI CLIP ViT-B/32 (MIT), `q4` primary, on the plain single-threaded WASM build.
- **Code supply:** Transformers.js is an exact-pinned npm dependency, bundled into the worker. The ORT WASM is self-hosted. Only the model weights come from a third party (Hugging Face, pinned sha).
- **Photos:** the default is to attach the scan photo after a successful scan, with an opt-out before photo selection. The model loads only after the photo is chosen.
- **Speed:** no device cutoff; "Processing…" covers the wait.

### Open questions

- **Levering:** skip until Phase 2, or scan against the active kitchen?

---

## Phase 1.5: Bar items and tap data (planned)

### Summary

Phase 1 suggests a build-your-own bar as one chip ("Salad Bar"); tapping it filters the menu and the user finds the parts by hand. Phase 1.5 ranks that bar's items against the photo the scanner already embedded, so the likely parts come first. It records suggestion interactions and links scans to confirmed meals for accuracy measurement and Phase 2 labels.

### Why not just add bar items as candidates

Inference time isn't the limit: the photo is embedded once, and each extra candidate costs one dot product. The problems are accuracy and space:

- **Detail:** CLIP turns the whole photo into one vector. It matches "a salad" well, but barely sees "cucumber slices" or "ham". Many parts are hidden (deli fillings inside bread, omelet fillings inside egg) or look alike (three cheeses, four breads).
- **Crowding:** bars hold a lot of items (BYOB alone has 88–89). With 8 chips, lettuce or tomato scoring near a real main would push mains off the row.

So bar items are ranked **only against each other**, in a second pass, and only for bars that already made the chip row.

### Two-pass ranking

1. **First pass:** dish and station candidates, scored and cut to 8 chips as in Phase 1.
2. **Second pass, per station chip shown:** the page reuses the crop vectors returned by the worker and applies softmax(100 · cos) over that station's items, using the same overview and tile scoring. The model worker is already disposed.
   - Use a station-specific filter for items such as dressings and sauces. Keep visible ingredients such as shredded lettuce, carrot sticks, pickled onions, and cheese that the top-level `isCondiment` rule can drop. Verify the filter against real salad and omelet bar menus. All items remain available through menu search.
   - Merge same-name items, as for dishes.
   - Keep the top 6 for the chip. There's no main prior: every bar item is a part.

### UI

- **Tapping a station chip** opens a row of that bar's top items under the chips, best first, as tap-to-add chips. **Nothing is selected without a tap**, as in Phase 1.
- **"All Salad Bar items"** at the end of the row keeps Phase 1's behavior: fill the menu search with the station name.
- A bar without item vectors yet (added since the last job run) falls back to the Phase 1 behavior.
- Phase 1 eligibility still applies, including hiding the scanner on station-only tabs such as Nolan's weekend breakfast.

### Data

- **Embeddings:** `scripts/embed-dishes.ts` already embeds composite-station items. Reuse those rows and the existing prompt version. Return the first-pass chips with the small crop vectors and dispose of the model worker. Show those chips immediately, then fetch eligible items for the suggested stations in a separate best-effort read and score them on the page using the shared scorer. Keep the Phase 1 dish-embedding readiness check independent. While station data loads, let users open the full station search. Missing vectors limit ranking to available items, and a failed read or an empty result leaves the full station search available.
- **Scan snapshot:** keep the existing bigint primary key and add a unique client-generated scan UUID for Phase 1.5 records. Write the selected hall, tab, and service date explicitly. Finalize once per UUID when the station read completes, fails, times out, or is cancelled after the first-pass chips were shown. Closing or replacing a visible result during the station read finalizes it with cancelled station data and flushes queued events once the insert succeeds. Ignore late results. A scan cancelled before any chips appear produces no snapshot. Keep top-level chips within the existing 8 KB cap and station lists in a separately bounded field, up to eight stations and six items each. Preserve ranked lists even if their rows are never opened. Use food ID, normalized name, and station where applicable.
- **Interactions:** append station opens and chip adds and removes to `plate_scan_events`, keyed by the scan UUID. Queue events until the snapshot insert succeeds, then send them with a per-scan sequence that preserves order and deduplicates retries. Drop queued events if the snapshot insert fails. Use a scoped database function that checks scan ownership. Keep direct reads of scan snapshots and photo-derived vectors restricted. Dish text embeddings remain readable by signed-in users. Snapshot delivery is best effort if the browser process exits.
- **Optional vectors:** disclose that opted-in scans upload photo-derived vectors that can be associated with the user's meal. Store them separately as bounded int8 crop vectors with scale, vision model revision and dtype, preprocessing and crop layout version, and codec version. Enable access for authorized project analysts only.
- **Retention:** an hourly job expires scan snapshots after 90 days, including unlinked scans and existing Phase 1 rows. Foreign keys remove dependent events, links, labels, and vectors. Soft deletion purges linked telemetry in the meal update transaction. Link creation locks that same meal row. Account deletion purges all user telemetry. Vector withdrawal rotates the server-side consent token and deletes stored vectors in one transaction, blocking stale in-flight writes.

### Meal attribution and save

- Attribute a cart only when a scan starts from an empty cart and displays first-pass chips. That association survives a failed station read and opening the cart. Manual additions are allowed for the same plate. Starting another scan with a populated cart clears attribution for that draft, since the cart can combine different photos. A new scan from an empty cart can establish a new association. Clear it on cart discard or hall, date, or meal tab change.
- Freeze attribution, hall, exact meal tab, and selected service date when the cart becomes a ranking draft. Carry station provenance through chip and menu selection when known. On save, the server verifies provenance against all authoritative Nutrislice rows for that exact hall, tab, and date before deduplication. Use a verified station or infer it only when the saved food resolves to one station. Record the station as unknown when multiple stations still fit or the source rows cannot be verified.
- Keep the existing `log_meal` then `rank_plate` flow. Only after both succeed, attempt the telemetry link in a separate database transaction. A service-role-only function receives the exact tab and provenance from the save action. It checks ownership, rank and deletion state, hall, and the meal's persisted `eaten_on` against the scan and draft date. A rollover can therefore omit the link while preserving the meal save. Derive confirmed selections from persisted `meal_dishes`, including items added through search or browsing. Apply server-verified station provenance only to matching saved rows. Persist the link and labels together, at most once per scan and per meal. If the snapshot is unavailable when linking or the write fails, keep the meal. Leave abandoned and ambiguous drafts unlinked.

### Measurement

- **Recall@8:** for each linked, eligible meal, count distinct confirmed dishes, collapse build-your-own items to one unit per verified station, and apply the Phase 1 evaluator's skip-station rules. Search or browse additions count as misses if absent from the chips. Report ambiguous station entries separately and exclude them when station ambiguity changes the unit or its match. Exclude ineligible tabs and meals with zero countable units, and report the exclusion counts.
- **Station item recall@6:** for each ranked station with confirmed items, count each normalized dish name once within that station. Divide the number of confirmed items represented in the top six by the number of confirmed items from that station, including items omitted by filters or missing vectors. Report coverage across all verified stations with confirmed items, including stations with no ranked list.
- **Validation:** report opens, adds, and removes as engagement, along with the fraction of scans linked to meals. Linked-meal recall measures agreement with selections that suggestions may have influenced. Before claiming an accuracy gain, compare station recall with an equal-length menu-order list on plates labeled independently of the suggestions. Use the same eligibility, matching, and cutoff rules for both lists.

### Changes

| File | Change |
|---|---|
| `candidates.ts` | `stationItems(dishes, meal)`: station-filtered items merged by name |
| `score.ts` | `rankStationItems(items, crops, top = 6)` |
| `protocol.ts`, `worker.ts` | Return first-pass chips and crop vectors so the model worker can be disposed before station scoring |
| `client.ts` | Fetch station item embeddings; insert scan snapshots and append interaction events |
| `scan-plate.tsx` | Station chip opens its item row; "All … items" link |
| Menu cart and meal save flow | Freeze draft attribution, preserve item provenance, and link after successful logging and ranking |
| New migration | Bounded snapshot fields, event and link tables, optional vector storage, scoped write functions, retention and deletion, and regenerated types |

### Expected accuracy

- **Likely useful:** salad and omelet bars (visible toppings), waffle vs. bagel, fruit at the Nature Bar.
- **Weak:** deli fillings and anything under a sauce.
- There are no labeled bar photos for the offline test. Linked confirmed meals provide labels for measuring station item recall in use.

### Open questions

- Should bar items whose score is close to the top one be shown pre-highlighted (still not selected)?
- 6 items per bar, or until the score falls far below the best?

---


## Retraining the text half on JHU meals (added Dec 8)

A scheduled pipeline fine-tunes CLIP's text half on logged meals. The image half is frozen, so phones download nothing new. Its training data:

- posted photos, encoded by the phone's own encoder;
- otherwise, the linked scan's shared vectors.

It starts at 30 labeled meals and scores each run by cross-validation over whole days. A run is promoted only when it beats the live model. The app uses the tuned dish vectors only when they cover the whole tab. See [scripts/plate-scan/train/README.md](../scripts/plate-scan/train/README.md).

---

## Phase 2: Portion estimates and a trained classifier (deferred)

### Summary

Estimate grams for each region so the cart's amounts and macros fill in automatically, and replace zero-shot matching with a classifier trained on Slopkins' own labeled photos.

### Capture

- **Live camera:** `getUserMedia` with `facingMode: "environment"`, plus a canvas or SVG overlay showing where the plate goes.
- **Tilt gating:** the DeviceOrientation API. The phone counts as flat when `beta` and `gamma` are both within about ±5°, and the shutter only enables then. On iOS, call `DeviceOrientationEvent.requestPermission()` from the tap. If permission is denied, fall back to a manual capture with a "hold flat" reminder.
- **Quality checks:**
  - average brightness;
  - the share of blown-out pixels, for glare.
- **Plate detection:** OpenCV.js Hough circles or ellipse fitting. The plate's diameter in pixels gives the scale, so region area converts to real area.

### Category curves

Area alone doesn't give weight. A spread-out slice of pizza and a heap of rice can cover the same part of the plate but weigh very different amounts. Fitting a curve per menu item would mean weighing 10–20 servings of each, which isn't practical for hundreds of rotating Nutrislice dishes.

Instead, put every dish in one of a few **shape categories** and fit one curve per category:

| Category | Examples | How area relates to weight |
|---|---|---|
| Flat | pizza, toast, pancakes, quesadilla | Close to linear: `g ≈ a × area`, since thickness barely changes. |
| Mounded | rice, pasta, mashed potatoes, salad | Grows faster than area, since bigger piles are also taller: `g ≈ a × area^b` with `b` around 1.3–1.5. |
| Pieces | chicken breast, cookies, nuggets | Better estimated by counting pieces × weight per piece than by area. |
| In a bowl | soup, cereal, yogurt | Plate area doesn't apply; estimate from how full the bowl is, or ask. |

- **Calibrating:** weigh about 15 servings per **category** instead of per dish. That's a few dozen weighings in total, done once.
- **Per-dish anchor:** each dish's Nutrislice serving weight (already parsed as `servingGrams` in `lib/menus.ts`) is set as the weight of a "typical" serving. The category curve then scales up or down from there.
- **Assigning categories:**
  - by station and name rules,
  - or by zero-shot CLIP against category prompts in the embed-dishes job,
  - with manual overrides stored per dish.
- Grams map straight onto the cart's existing **g** unit (`servingsOf` already converts grams to servings with `servingGrams`), so the macros in the nutrition label work with no new code.

### Other Phase 2 items

- **Region splitting (moved from Phase 1):** SlimSAM (`Xenova/slimsam-77-uniform`, Apache-2.0, 8.9 + 4.9 MB `q8`) splits the plate into food regions with a point-grid prompt. Each region is then classified, and its area feeds the category curves. Lessons from the Phase 1 reviews:
  - **Memory:** score masks on the 256 × 256 `pred_masks` (calling `post_process_masks` on a batch upscales everything to full size, about 450 MB).
  - **Mask choice:** filter all 3 masks per point before choosing, since SAM often rates the whole-plate mask highest.
  - **Region count:** cap the number of regions.
  - **Close-ups:** fall back to the whole photo.
- **Region editing:** draw to add a region, and split one that merged (two foods touching).
- **Trained classifier:** evaluate a multilabel linear probe using opted-in, version-matched Phase 1.5 crop vectors and confirmed meal-level labels. Region classifiers require separately collected opt-in images with region labels. Training a pixel model such as MobileNetV3 or EfficientNet-Lite requires opt-in images and labels at the intended prediction level.
- **Data model:**
  - per-dish `shape_category` and curve overrides, on a `dish_scan_profiles` table keyed by `dish_id`;
  - `plate_scans` extended with region coverage, estimated grams, tilt values and user corrections.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Heaped foods: area misses height | Shape categories (Mounded uses a steeper curve); a "tall" flag per dish. |
| Lighting and glare | Pre-capture warnings, plus advice to avoid overhead spotlights. |
| Plate partly out of frame | Require most of the circle to be found, otherwise ask for a retake. |
| Plate sizes differ between halls | Store the plate diameter per hall; Levering's to-go boxes need their own rule or no portion estimate. |
| Privacy, if photos are uploaded for training | Crop to the plate before storing, and set a retention policy. |

### Open questions

- Are FFC and Nolan's plates all the same known size?
- Should user-drawn regions be saved as training data for a better segmenter?
- Should cropped photos be uploaded for training, or only the results?
- What portion accuracy is "good enough" (for example ±15%)?
