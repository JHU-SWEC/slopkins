# Database Schema

Postgres on Supabase. All tables live in `public`. Each feature owner writes the migrations for their own tables (`supabase migration new <name>`).

Diagram: [schema-diagram.md](schema-diagram.md).

## Conventions

- Primary keys: `bigint generated always as identity`, except `profiles.id` (`uuid`, matches `auth.users.id`).
- Timestamps: `timestamptz not null default now()`.
- Every foreign key gets an index.
- RLS is enabled on every table. No table ships without policies.
- Names are `snake_case`. Table names are plural.

## Dining (owner: Kyle)

### `dining_halls`

| column | type   | notes                                    |
| ------ | ------ | ---------------------------------------- |
| id     | bigint | PK                                       |
| slug   | text   | unique, e.g. `ffc`, `nolans`, `levering` |
| name   | text   | not null                                 |

### `nutrislice_menus`

Maps each Nutrislice menu (one school plus one menu type) to a hall. A hall can have several. The ingest loops over this table.

| column         | type             | notes                                                                |
| -------------- | ---------------- | -------------------------------------------------------------------- |
| id             | bigint           | PK                                                                   |
| dining_hall_id | bigint           | FK `dining_halls`                                                    |
| school_slug    | text             | not null, e.g. `nolans-on-33rd`, `site-1`                            |
| menu_type_slug | text             | not null, e.g. `nolans-dinner-2`                                     |
| meal           | `meal_type` enum | nullable, `breakfast`, `lunch`, `dinner`. Null for Levering kitchens |
| label          | text             | not null, e.g. "Red Lantern Kitchen"                                 |

- Unique: `(school_slug, menu_type_slug)`.
- Fetch URL: `https://hopkinsdining.api.nutrislice.com/menu/api/weeks/school/{school_slug}/menu-type/{menu_type_slug}/{yyyy}/{mm}/{dd}/`

### `dishes`

| column             | type        | notes                                       |
| ------------------ | ----------- | ------------------------------------------- |
| id                 | bigint      | PK                                          |
| nutrislice_food_id | bigint      | unique, `food.id`, dedupe key for ingest    |
| name               | text        | not null                                    |
| calories           | numeric     | nullable, `rounded_nutrition_info.calories` |
| protein_g          | numeric     | nullable, `g_protein`                       |
| carbs_g            | numeric     | nullable, `g_carbs`                         |
| fat_g              | numeric     | nullable, `g_fat`                           |
| serving_size       | text        | nullable, e.g. `1 oz`                       |
| dietary_tags       | text[]      | not null default `'{}'`, from `food.icons`  |
| rankable           | boolean     | not null default `true`, see below          |
| created_at         | timestamptz |                                             |

- `rankable = false` for sides, toppings, cereals, sauces and drinks. Set it from `isMainDish` in `lib/menus.ts` (serving size, calories and protein, plus name lists); admins can flip it. Since plates are ranked as a whole (2026-11-26), nothing uses it.

### `menu_items`

One row per dish served on a Nutrislice menu on a date.

| column             | type   | notes                                               |
| ------------------ | ------ | --------------------------------------------------- |
| id                 | bigint | PK                                                  |
| nutrislice_menu_id | bigint | FK `nutrislice_menus`                               |
| dish_id            | bigint | FK `dishes`                                         |
| served_on          | date   | not null                                            |
| station            | text   | nullable, from the preceding `is_section_title` row |

- Unique: `(nutrislice_menu_id, dish_id, served_on)`. Ingest upserts on it.
- Index: `(nutrislice_menu_id, served_on)` for the landing page query.
- Ingest skips rows where `is_section_title` is true or `food` is null.

### `dish_alerts`

| column     | type        | notes         |
| ---------- | ----------- | ------------- |
| user_id    | uuid        | FK `profiles` |
| dish_id    | bigint      | FK `dishes`   |
| created_at | timestamptz |               |

- PK: `(user_id, dish_id)`.

### `dish_favorites`

Dishes you heart on a menu. On a day one of them is served, you get a notification, built from that day's menus when notifications load (no notifications table).

| column     | type        | notes         |
| ---------- | ----------- | ------------- |
| user_id    | uuid        | FK `profiles` |
| dish_id    | bigint      | FK `dishes`   |
| created_at | timestamptz |               |

- PK: `(user_id, dish_id)`.

### RLS

- `dining_halls`, `nutrislice_menus`, `dishes`, `menu_items`: readable by everyone. Only the ingest job writes to them, using the service role key on the server, never the client.
- `dish_alerts`: readable by everyone (Want to Try is public on profiles). A user can insert and delete only their own rows.
- `dish_favorites`: private. A user can read, insert and delete only their own rows.

## Add + Rank (owner: Jonny)

Pipeline: log a meal (`log_meal`), then rank the plate as a whole (`rank_plate`). The app always ranks: there's no skip or "log only" (`log_meal`'s `p_rank = false` is unused). Design notes: [features/ranking/README.md](../features/ranking/README.md).

### `meals`

One visit to one hall (`kind` `plate`), or a text post (`note`): text, maybe a photo, and no hall, dishes or ranking, made by `create_text_post`. Filter on `dining_hall_id is not null` when you only want meals. The feed can read these.

| column         | type             | notes                                        |
| -------------- | ---------------- | -------------------------------------------- |
| id             | bigint           | PK                                           |
| user_id        | uuid             | FK `profiles`                                |
| kind           | text             | `plate` (default) or `note`                  |
| dining_hall_id | bigint           | FK `dining_halls`, null only on a `note`     |
| meal           | `meal_type` enum | nullable, null for Levering kitchens         |
| eaten_on       | date             | not null, defaults to today in New York time |
| caption        | text             | nullable, at most 500 characters; set by `log_meal` |
| client_id      | uuid             | nullable, unique per user; the iPhone app's id for the draft, so a retry doesn't post twice |
| created_at     | timestamptz      |                                              |

- Index: `(user_id, created_at desc)`.

### `meal_dishes`

| column      | type               | notes                                              |
| ----------- | ------------------ | -------------------------------------------------- |
| meal_id     | bigint             | FK `meals` `on delete cascade`                     |
| dish_id     | bigint             | FK `dishes`                                        |
| rank_status | `rank_status` enum | `pending`, `ranked`, `skipped`, `unrankable`       |

- PK: `(meal_id, dish_id)`.
- `log_meal` sets every dish `pending` (or `skipped` for "log without ranking"). A plate is waiting to be ranked while any of its rows is `pending`. `unrankable` only appears on meals logged before 2026-11-26.

### `comparisons`

Raw log of every "X or Y" answer.

| column         | type        | notes         |
| -------------- | ----------- | ------------- |
| id             | bigint      | PK            |
| user_id        | uuid        | FK `profiles` |
| winner_dish_id | bigint      | FK `dishes`   |
| loser_dish_id  | bigint      | FK `dishes`   |
| created_at     | timestamptz |               |

- Check: `winner_dish_id <> loser_dish_id`.

### `rankings`

A user's ranked list. One row per dish the user has ranked.

| column     | type        | notes                                   |
| ---------- | ----------- | --------------------------------------- |
| user_id    | uuid        | FK `profiles`                           |
| dish_id    | bigint      | FK `dishes`                             |
| sentiment  | `sentiment` enum | `liked`, `fine`, `disliked`   |
| score      | numeric     | not null, kept in the sentiment's band  |
| comment    | text        | nullable                                |
| created_at | timestamptz |                                         |
| updated_at | timestamptz |                                         |

- PK: `(user_id, dish_id)`.
- Check: `score` is finite (no `NaN` or `Infinity`).
- Check: `score` sits in its sentiment's band: liked (7, 10], fine (4, 7], disliked (0, 4].
- Within a band, scores are spread evenly by rank: `sentiment_score(sentiment, position, group_size)`. Ordering by `score desc` gives the list order.
- Index: `(user_id, score desc)` for the "My list" page.

### `plate_rankings`

A user's ranked plates. One row per logged meal the user has ranked. Replaced `rankings` in the app on 2026-11-26 (`rankings` is kept, but nothing writes to it anymore).

| column     | type        | notes                                   |
| ---------- | ----------- | --------------------------------------- |
| meal_id    | bigint      | PK, FK `meals` (cascade)                |
| user_id    | uuid        | FK `profiles`                           |
| sentiment  | `sentiment` enum | `liked`, `fine`, `disliked`   |
| score      | numeric     | not null, kept in the sentiment's band  |
| comment    | text        | nullable, at most 500 characters        |
| created_at | timestamptz |                                         |
| updated_at | timestamptz |                                         |

- Same bands and spreading as `rankings`. Plates whose posts were deleted are left out of the groups.
- Index: `(user_id, score desc)`.

### `dish_scores`

Global score per dish: the average score of every ranked plate (`plate_rankings`) the dish was on, across all users. Every dish counts, sides too. A view (`security_invoker`), so deleted posts drop out.

| column       | type    | notes |
| ------------ | ------- | ----- |
| dish_id      | bigint  |       |
| avg_score    | numeric |       |
| num_rankings | int     | number of ranked plates |

### RPCs

`log_meal` and `rank_dish` are `security invoker`, so RLS still applies.

- `log_meal(p_dining_hall_id, p_meal, p_dish_ids, p_rank default true) returns bigint`: inserts the meal and its dishes in one transaction, returns the meal id.
- `log_and_rank_meal(…log_meal's, p_sentiment, p_above, p_below, p_client_id) returns bigint`: `log_meal` and `rank_plate` in one transaction, between two neighboring plates (null at either end). The same `p_client_id` again returns the first meal. Errors: `SK002` the plates aren't neighbors anymore, `SK003` over 30 meals a day, `23505` the first meal was deleted.
- `rank_plate(p_meal_id, p_sentiment, p_position, p_comment)`: `security definer` (users can't write `plate_rankings` directly). Checks the meal is the caller's and not deleted, upserts the plate at `p_position` (0-based, within the sentiment group, not counting this plate), re-spreads scores in the new group and the old one if it moved, and marks the meal's `pending` and `skipped` dishes `ranked`.
- `rank_dish(p_dish_id, p_sentiment, p_position, p_comment, p_meal_id, p_comparisons)` (no longer called by the app): logs the comparisons, upserts the ranking at `p_position` (0-based, within the sentiment group, not counting this dish), re-spreads scores in the new group and the old one if the dish moved, and marks the meal row `ranked`. Rejects unrankable dishes.

### RLS

- `meals`, `meal_dishes`: readable by everyone. A user can insert and delete only their own meals, and insert, update and delete dishes only on their own meals.
- `comparisons`: a user can insert and select only their own rows.
- `rankings`: readable by everyone (profiles and the feed show them). A user can insert, update and delete only their own rows.
- `plate_rankings`: readable by everyone. No direct writes; only `rank_plate`.

## Auth + Profile + Social (owner: Lucas, Amy)

### `profiles`

| column       | type        | notes                                                                |
| ------------ | ----------- | -------------------------------------------------------------------- |
| id           | uuid        | PK, FK `auth.users` `on delete cascade`                              |
| username     | text        | unique, not null, `^[a-z0-9_]{3,20}$`                                |
| display_name | text        | ≤ 50 chars                                                           |
| avatar_url   | text        | path in the Storage bucket `avatars`, e.g. `<user id>/<file>.png`    |
| grade        | text        | nullable, `Freshman`, `Sophomore`, `Junior`, `Senior`, `Graduate`, `Other` |
| major        | text        | nullable, ≤ 80 chars                                                 |
| bio          | text        | nullable, ≤ 300 chars                                                |
| is_developer | boolean     | not null, default false; maintainers set this for the Slopkins Dev profile badge |
| created_at   | timestamptz |                                                                      |

- Create the row with a trigger on `auth.users` insert.
- Sign-in is Google OAuth through Supabase Auth. The trigger runs on a user's first sign-in.
- Users can update `username`, `display_name`, `avatar_url`, `grade`, `major`, `bio`.

### `user_dining_halls`

Halls a user has been to or wants to try. Shown on the profile.

| column         | type        | notes                         |
| -------------- | ----------- | ----------------------------- |
| user_id        | uuid        | FK `profiles`                 |
| dining_hall_id | bigint      | FK `dining_halls`             |
| status         | text        | `visited` or `want_to_go`     |
| created_at     | timestamptz |                               |

- PK: `(user_id, dining_hall_id, status)`. A hall can be both visited and want-to-go.
- Index: `dining_hall_id`.

### `profile_rank(target uuid)`

Function. Returns `dishes_ranked` (now the number of plates ranked; the column kept its name), `rank` (1 = most plates ranked; ties share a rank) and `total_users`. Shown on profiles as "#3 rank" (the total isn't shown).

### Storage: `avatars` bucket

Public bucket, 5 MB limit, JPG/PNG/WebP/GIF. Users can upload, replace and delete only inside the folder named after their user id.

### `follows`

| column      | type        | notes         |
| ----------- | ----------- | ------------- |
| follower_id | uuid        | FK `profiles` |
| followee_id | uuid        | FK `profiles` |
| created_at  | timestamptz |               |

- PK: `(follower_id, followee_id)`.
- Check: `follower_id <> followee_id`.
- Index: `followee_id`.

### Feed

No table. Query `rankings` joined with `follows` where `follower_id = auth.uid()`, ordered by `updated_at desc`. Add an index on `rankings (updated_at desc)` if the query is slow.

### Push notifications

For the iPhone app. Setup is in [its README](../apps/mobile/README.md#push-setup).

- `push_tokens` (`token` PK, `user_id`, `last_seen_at`): each person's phones, ten at most. No access except through `register_push_token` and `unregister_push_token`.
- `push_settings` (`user_id` PK, `comments`, `tags`, `follows`, `likes`): what to hear about. No row means the defaults: everything but likes. A user can read and change only their own row.
- `notification_outbox`: one row per push, filled by triggers on `follows`, `meal_comments`, `comment_mentions`, `meal_tags`, `meal_likes` and `saved_plates`. No access for users. The website takes a row with `claim_notification(id)`. `private.sweep_notifications()` runs every five minutes: it retries unsent rows, drops those over an hour old, and deletes the rest after a day.

### RLS

- `profiles`: readable by everyone. A user can update only their own row.
- `follows`: readable by everyone. A user can insert and delete only rows where `follower_id = auth.uid()`.
- `user_dining_halls`: readable by everyone. A user can insert and delete only their own rows.

## Workflow

1. Write the migration in `supabase/migrations/`.
2. Test it locally with `supabase db reset`.
3. Regenerate types with `supabase gen types typescript --local > packages/core/src/database.types.ts`.
4. Open a PR. Don't apply migrations to the remote project by hand.
