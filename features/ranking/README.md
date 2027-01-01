# Log + Rank Flow
Owner: Jonny

Log a meal, then rank the plate as a whole. Schema: [docs/database-schema.md](../../docs/database-schema.md#add--rank-owner-jonny).

## Pipeline

1. **Log** (`/dining/[slug]`, picked from the campus map or the list at `/dining`, or the hall tabs on a hall's page). Tap what you had (or scan your plate); the bar lists them back. Any plate can be ranked, sides and all.
   - The arrow opens `/rank` with the meal as an unsaved draft (`draft.ts`, in sessionStorage). Nothing is written yet. The photo, caption, title and tags added there are kept in the draft, also when you go back and change the plate; Home and Menus show "Finish ranking your plate" while there is one (`components/draft-banner.tsx`). There's no "log only": every plate gets ranked.
   - Any day the menu can be browsed for, up to today, can be logged: last week and this week, so 7 to 13 days back (`canLogOn` in `packages/core/src/dates.ts`, mirrored by `log_meal`). That covers a late dinner ranked after midnight or a forgotten meal. The meal is saved on the menu's day (`meals.eaten_on`, from the draft's `serviceDate`), not the day it's ranked. Later days are browse-only; scanning is today only.
   - The menu lists the day's mains best-first ("Best today", by `dish_scores`), then the rest, then "Always here": dishes served every day that week (`MenuTab.staples`, from the cached week in `lib/menus.ts`).
2. **Rank** (`/rank`). The whole plate:
   - "How was it?": Loved it / It was fine / Not for me (liked / fine / disliked). A new plate can get a photo and caption on this step.
   - "Which plate was better?" against your past plates, binary search within that verdict's group (at most ⌈log₂(n+1)⌉ questions). **Too close to call** ends the questions early and puts the new plate right above the one it was compared with.
   - Saves (`rank_plate`) as soon as the plate's spot is known: on the last answer, or right after the verdict when there's nothing to compare. No separate save step.
   - On the last answer, `logAndRankMealAction` saves the meal and its ranking together in one transaction (`log_and_rank_meal`), so a plate is never posted unranked.
   - No skip. Leave before the last answer and nothing is saved.
3. **Summary**. The score reveal: the plate's score in its verdict color and its spot on your list. **Change ranking** (and **Re-rank** in the post's ⋯ menu) opens `/rank?meal=<id>&change=1` to answer again; the plate keeps its old spot until the new one is saved. Older plates that were skipped show **Rank it**.

Older meals were saved before ranking, so a queue still exists for them in `meal_dishes.rank_status`: a plate is waiting while any of its dishes is `pending`, and `rank_plate` marks them all `ranked`. The Log page shows "A plate to rank" for those, which opens `/rank?meal=<id>`. New meals never enter the queue.

## Scoring

Beli-style: the verdict picks a band (liked 7–10, fine 4–7, disliked 0–4), and the plate's position in that group spreads it evenly across the band. A disliked plate never outscores a liked one. Scores are re-spread whenever a group changes, so `plate_rankings.score` is always the list order.

A dish's score isn't something anyone rates: `dish_scores` is the average score of every ranked plate the dish was on, across all users (every dish counts, sides too).

Plates replaced per-dish ranking on 2026-11-26. The old `rankings`, `comparisons` and `rank_dish` are still in the database with their data, but the app no longer writes to them. `dishes.rankable` is still set on log but no longer used. `score.ts` and the SQL `sentiment_score` must stay in sync.

## Code

The rules and reads shared with the iPhone app are in `packages/core/src/ranking/`:

| file | what |
| ---- | ---- |
| `queries.ts` | Reads: a user's ranked plates, one meal, meals waiting to be ranked. |
| `format.ts` | `mealTitle`, e.g. "FFC · Lunch", and `mealDate`. |
| `insertion.ts` | Binary search over a sentiment group. |
| `score.ts` | Band scores. |

The website's own code is here:

| file | what |
| ---- | ---- |
| `save-meal.ts` | Saving a meal or a dish from a menu, shared by the server actions and the iPhone app's `/api/v1` routes: `logAndRankMeal`, `saveDish`. |
| `actions.ts` | Server actions: `logAndRankMealAction`, `rankPlateAction` (`rank_plate`), `rerankPlateAction` (`meal_dishes` updates), `setSavedAction` (Want to Try and favorites). |
| `components/RankMeal.tsx` | Rank step + summary for one meal. |
| `components/RankPlate.tsx` | Verdict / compare for one plate. |
| `components/PendingMeals.tsx` | "Plate to rank" banner. |
| `components/rankings-list.tsx` | The profile's Rankings tab: ranked plates as numbered rows with a Best / Worst switch (`/my-list` redirects to yours). |
| `components/serif-score.tsx` | A score as a number in its verdict color, the one score style everywhere (feed, Rankings, eatmap, Slop of the Week). |

Everything is in Supabase; you need to be signed in to log or rank. The browser sends only Nutrislice food ids. `logAndRankMealAction` re-fetches today's menu on the server, adds any new `dishes` (`rankable` from `isMain`, only on insert so admin fixes stick) and `menu_items` with the secret-key client (`lib/supabase/admin.ts`), then calls `log_and_rank_meal` as the user. That takes the two plates the new one goes between, so a list that changed in the meantime is refused (`SK002`) instead of landing in the wrong spot; the website sends a position and the server looks up the two plates. New meals are capped at 30 a day per person by a trigger on `meals`. Dish ids everywhere else are `dishes.id`. Hall and station labels come from the `dish_places` view (latest `menu_items` row).

## Ranking methods considered

| method | how | verdict |
| ------ | --- | ------- |
| **Per dish, verdict + pairwise insertion** (used until 2026-11-26) | Bucket, then 1–3 "X or Y?" questions | Stable personal list, few taps, comparisons double as data. Matches how people think about specific dishes. |
| Per dish, star/number rating | Tap 1–10 | Fastest, but scores drift and cluster (everything's a 7), and lists don't feel earned. Could be a "quick rate" fallback. |
| **Per plate, verdict + pairwise insertion** (chosen) | Same flow as per dish, for the whole meal | One ranking per meal, so it's quicker and matches how people post. The score can't be attributed to one dish (a great curry and bad rice average out), so it helps less with "what should I get?". |
| Per plate, then attribute | Rate the plate, then "what carried it?" | Interesting, but two steps for less signal than per-dish. |
| Elo / Bradley–Terry from comparisons | Global scores from all users' comparisons | Good for a *global* leaderboard later; `comparisons` already logs the raw data. Not for personal lists, where insertion is exact and cheaper. |
| Ranking menu instances | Rank "FFC tikka on Nov 18" | Captures day-to-day quality swings, but lists fill with duplicates. Could show as "last time it was…" on the dish instead. |

Possible follow-ups: global Elo from `comparisons` for the landing page sort; "quick rate" (verdict only, placed at the middle of its band) for people who don't want comparisons; re-asking a comparison when two adjacent dishes were placed far apart in time.
