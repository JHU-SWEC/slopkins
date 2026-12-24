# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Slopkins is a Beli-style app for JHU meal-plan students: rank dining hall plates by pairwise "which plate was better?", browse today's menus (FFC, Nolan's, Levering from the public Nutrislice API; the BLC cafe from its Square store; the Student Center's stalls, copied by hand from Transact), and follow friends' meals. See [README.md](README.md) and [docs/](docs/).

## Commands

```bash
npm run dev            # http://localhost:3000 (needs .env.local, see README)
npm run typecheck      # website, packages/core and the iPhone app
npm test               # node --test on every *.test.ts
npm run test:api       # tests/api against a local Supabase and `npm run dev` (tests/api/README.md)
npm run lint           # eslint: the website and packages/core, then the app with its own config
npm run build
```

CI runs typecheck, lint and the tests. Run those and the build before opening a PR.

Database:

```bash
npx supabase@2 migration new <name>     # new file in supabase/migrations/
supabase db reset                       # apply migrations locally
supabase gen types typescript --local > packages/core/src/database.types.ts
```

## Rules

- **Next.js 16 with `cacheComponents` and `partialPrefetching` on.** APIs differ from older versions; read `node_modules/next/dist/docs/` before writing Next code. Conventions used here:
  - Middleware is `proxy.ts` (exported `proxy` function), not `middleware.ts`.
  - Pages that read the user/cookies call `await connection()` first and wrap dynamic parts in `<Suspense>`.
  - Server Actions call `refresh()` from `next/cache` after writes.
  - Only `lib/menus.ts` uses `"use cache"` + `cacheLife("hours")` (Nutrislice weeks, the Square cafe menu).
- **Migrations:** never edit one that has already been applied; write a new one. Commit the regenerated `packages/core/src/database.types.ts` in the same PR. Don't change schema in the Supabase dashboard, and don't push migrations to the shared project except from `main` after merge. Every table has RLS with policies.
- Branch off `main` and open a PR; don't push to `main`.
- `packages/core/src/ranking/score.ts` (`SCORE_RANGES`, `sentimentScore`) is mirrored by the SQL function `public.sentiment_score`. Change both together.
- Server-only secrets must never use the `NEXT_PUBLIC_` prefix.

## Architecture

**Layout.** `app/` holds routes only; logic lives in `features/<area>/` (`ranking`, `feed`, `auth-social`, `tour`, `dining`, `push`) as components plus `actions.ts` (`"use server"` writes, return `{ error? }`). Reads the iPhone app needs too are in `packages/core/src/<area>/`. Shared website code is in `lib/`: use its pieces instead of writing new ones, e.g. `dialog.tsx` (`Dialog`, `useModal`), `more-menu.tsx` (a ⋯ menu with its confirm step), `use-dismiss.ts`, `icons.tsx`, `ui.tsx` (`button()`), `listRoute` in `pagination.ts` for a "load more" route, and `email.ts`.

The menu page is `app/(app)/dining/[slug]/menu-picker.tsx`: it holds the state (tabs, plates, scans, built plates) and the list. What it shows around the list is beside it: `plate-bar.tsx`, `dish-sheet.tsx`, `built-plate.tsx`, `scan-guide.tsx` (the scan button and its animations), `dish-marks.tsx`.

**`packages/core`** is plain TypeScript the website shares with the iPhone app: halls, hours, dates, ranking rules, name rules, Supabase queries and the generated database types. It never imports React, Next or Expo and never reads `process.env` (ESLint checks this). Import each file by its own path (`@slopkins/core/dates`), never through an index file or a re-export.

**`apps/mobile`** is the iPhone app: Expo SDK 58, Expo Router, TanStack Query, `StyleSheet` with `lib/theme.tsx`. Read [its README](apps/mobile/README.md) first. It talks to Supabase directly and to `/api/v1`; it never calls Server Actions and imports nothing from the website except `packages/core`. Its packages are pinned to the versions Expo SDK 58 expects (`node_modules/expo/bundledNativeModules.json`). Vercel doesn't install or build it.

In the website, `app/(app)/` is the shell with bottom nav/sidebar; it does **no** auth check — each page decides what signed-out visitors see.

**Supabase clients** (`lib/supabase/`):
- `server.ts` — `createClient()` for Server Components/Actions/Route Handlers. Use `getSignedInUser(supabase)` to get the user: it verifies the JWT locally via `getClaims()` (no network call). Use `auth.getUser()` only when live account data is needed.
- `client.ts` — browser client.
- `admin.ts` — secret-key client that bypasses RLS (`server-only`). Only for writes users can't make themselves, e.g. inserting `dishes`/`menu_items` from Nutrislice.
- `proxy.ts` — `updateSession` refreshes the session on every request and sends a new account (still on its hidden placeholder `user_…` name) to `/welcome` to pick a username before anything else. `packages/core/src/profile/onboarding.ts` suggests a free one from its Google or Apple name, never with numbers, and saves the pick; the app's screen (`apps/mobile/components/pick-username.tsx`) uses the same functions. Checked once per browser via a cookie keyed by user id.

**`/api/v1`** (`app/api/v1/`) is for the iPhone app only: menus, logging a meal, saving a dish, reports. Everything else the app reads straight from Supabase.
- The login is a Supabase token in `Authorization: Bearer` (`lib/supabase/token.ts`), never a cookie, and there are no CORS headers. `proxy.ts` skips these routes.
- Logic is shared: a plain function takes `{ supabase, userId }`, and both the Server Action and the route call it. `lib/api.ts` has the error shape and cache headers; `packages/core/src/api/types.ts` has the request and response types and error codes.
- **Phones keep old versions for months.** Only add optional fields to responses, RPC parameters with defaults, and never rename or remove something a released app uses (docs/ios-app-plan.md, "Living with old app versions").

**Pushes.** Triggers fill `notification_outbox`; the row's insert calls `/api/internal/push` (secret in the Vault and `PUSH_WEBHOOK_SECRET`), and `features/push/deliver.ts` claims it with `claim_notification` and sends it through Expo. A new notification kind needs a trigger, `wants_push`, `claim_notification` and `features/push/message.ts`. `packages/core/src/links.ts` decides which paths the app opens.

**Data writes go through Postgres RPCs** where they span tables or need permission logic (`log_and_rank_meal`, `rank_plate`, `get_feed`, `get_posts`, `profile_rank`, `soft_delete_meal`, `set_meal_caption`, …), defined in `supabase/migrations/`. Meals and comments are soft-deleted.

**Menus.** `packages/core/src/halls.ts` maps each hall to its Nutrislice school and menu-type slugs. `lib/menus.ts` fetches and caches a whole week per menu server-side (Nutrislice has no CORS). The BLC cafe (`source: "square"`) instead has one fixed menu from its Square Online store (`lib/square-menu.ts`), the same every day and never snapshotted; its dishes get negative food ids (hashed Square ids) so they share `dishes.nutrislice_food_id` with Nutrislice's positive ids. The Student Center (slug `stuce`, `source: "transact"`) works the same way, but its stalls only sell through Transact Mobile Ordering (no public API), so their menus are kept by hand in `lib/stuce-menu.ts` (copied from weborder.transactcampus.com/87/<location id>); one tab per stall, each with its own hours in `packages/core/src/hours.ts`. Ingredients are left out of the menu payload and fetched on demand by `app/(app)/dining/[slug]/details/route.ts`. What's being served now comes from each hall's posted hours, hardcoded in `packages/core/src/hours.ts` (update them when Hopkins Dining changes them; holidays need nothing, since Nutrislice posts no menu).

**Log → rank flow** (details in [features/ranking/README.md](features/ranking/README.md)):
1. On `/dining/[slug]` (`/dining` is an overview of every hall: a campus map, `features/dining/map/`, over a list), "Rate →" on the plate bar saves **nothing**: the picked meal goes to `/rank` as a draft in sessionStorage (`features/ranking/draft.ts`). The photo and caption are added on `/rank`'s first step. A dish's ⋯ sheet also has "I had this · rank it" (just that dish) while the plate is empty. Each meal tab keeps its own plate. Any browsable day up to today can be logged (`canLogOn` in `packages/core/src/dates.ts`, mirrored by `log_meal`); the meal is saved on the menu's day.
2. `/rank` (`RankDraft`): pick a verdict (liked/fine/disliked), then binary-insert against past plates in that group (`insertion.ts`). On the last answer, `logAndRankMeal` (`features/ranking/save-meal.ts`, called by the website's Server Action and by `/api/v1/meals`) re-fetches the menu on the server (the browser sends only Nutrislice food ids), upserts dishes with the admin client, then calls `log_and_rank_meal` as the user, which saves the meal and its place in one transaction. So a meal is never posted unranked, and leaving mid-ranking saves nothing.
3. Scores are banded by verdict (liked 7–10, fine 4–7, disliked 0–4) and re-spread across the band whenever a group changes, so `plate_rankings.score` always matches list order. `dish_scores` averages plate scores across all users.
4. Legacy: meals saved unranked before this flow are unranked while any `meal_dishes.rank_status` is `pending`; the Log page shows "A plate to rank", which opens `/rank?meal=<id>`.

The rank flow animates with React's `<ViewTransition>` (your plate's name glides between steps; CSS in `app/globals.css`). React holds a view transition until new images load, so per-tap updates (each comparison) are plain state updates, not transitions.

Ranking is per plate since 2026-11-26. The old per-dish tables (`rankings`, `comparisons`, `rank_dish`) and `dishes.rankable` still exist but the app no longer uses them.

**Styling.** Warm paper and ink (`--background`, `--panel`, warm gray scale in `app/globals.css`); verdict colors are `liked`/`fine`/`disliked` utilities. One font everywhere: Geist (`font-sans`). `font-serif` marks big moments (titles, dish and plate names, scores) and is Geist too. Tailwind 4 via the Turbopack loader. Dark mode follows `data-theme` on `<html>` (toggle), not the OS. `app/globals.css` remaps many light utility classes (`bg-white`, gray scale, tints) under `[data-theme="dark"]`, so existing components get dark mode automatically; new components may use `dark:`.

**Deployment.** Vercel, region `pdx1` (next to Supabase in `us-west-2`) because every page makes several DB calls. Images are allowed only from the Supabase `avatars` and `meal-photos` public buckets (`next.config.ts`).
