# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Slopkins is a Beli-style app for JHU meal-plan students: rank dining hall plates by pairwise "which plate was better?", browse today's menus (FFC, Nolan's, Levering from the public Nutrislice API; the BLC cafe from its Square store; the Student Center's stalls, copied by hand from Transact), and follow friends' meals. See [README.md](README.md) and [docs/](docs/).

## Commands

```bash
npm run dev            # http://localhost:3000 (needs .env.local, see README)
npx tsc --noEmit       # typecheck
npm run lint           # eslint (next core-web-vitals + typescript)
npm test               # unit tests (node:test via tsx), also run in CI
npm run build
```

Run typecheck, lint, tests and build before opening a PR.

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
- **Migrations:** never edit one that has already been applied; write a new one. Commit the regenerated `packages/core/src/database.types.ts` (re-exported from `lib/supabase/database.types.ts`) in the same PR. Don't change schema in the Supabase dashboard, and don't push migrations to the shared project except from `main` after merge. Every table has RLS with policies.
- Branch off `main` and open a PR; don't push to `main`.
- `features/ranking/score.ts` (`SCORE_RANGES`, `sentimentScore`; the code is in `packages/core/src/ranking/score.ts`) is mirrored by the SQL function `public.sentiment_score`. Change both together.
- Server-only secrets must never use the `NEXT_PUBLIC_` prefix.
- **Text filter:** the database refuses blocked words in captions, titles, comments, ranking notes and profile text with SQLSTATE `SK001` (`private.blocked_terms`, seeded by `scripts/seed-blocked-terms.ts`). Turn it into a message with `isBlockedText` from `lib/text-filter.ts`.

## Architecture

**Layout.** `app/` holds routes only; logic lives in `features/<area>/` (`ranking`, `feed`, `auth-social`, `tour`, `dining`) with a consistent split: `queries.ts` (server reads), `actions.ts` (`"use server"` writes, return `{ error? }`), plus components. Shared code is in `lib/`. Plain TypeScript the iOS app will share (halls, hours, dates, database types, ranking logic, plate titles, name rules) lives in `packages/core` (npm workspace `@slopkins/core`); the old paths are one-line re-exports, so keep importing those. Core may not import React, Next, `@/` paths or `process.env` (ESLint enforces it). `app/(app)/` is the shell with bottom nav/sidebar; it does **no** auth check — each page decides what signed-out visitors see.

**Supabase clients** (`lib/supabase/`):
- `server.ts` — `createClient()` for Server Components/Actions/Route Handlers. Use `getSignedInUser(supabase)` to get the user: it verifies the JWT locally via `getClaims()` (no network call). Use `auth.getUser()` only when live account data is needed.
- `client.ts` — browser client.
- `admin.ts` — secret-key client that bypasses RLS (`server-only`). Only for writes users can't make themselves, e.g. inserting `dishes`/`menu_items` from Nutrislice.
- `proxy.ts` — `updateSession` refreshes the session on every request and gives a new account (still on its hidden placeholder `user_…` name) a username made from its Google name, via `giveDefaultUsername` in `lib/supabase/onboarding.ts`; it can be changed in Edit profile. Checked once per browser via a cookie keyed by user id.

**Data writes go through Postgres RPCs** where they span tables or need permission logic (`log_meal`, `rank_plate`, `get_feed`, `get_posts`, `profile_rank`, `soft_delete_meal`, `set_meal_caption`, …), defined in `supabase/migrations/`. Meals and comments are soft-deleted.

**Menus.** `lib/halls.ts` maps each hall to its Nutrislice school and menu-type slugs. `lib/menus.ts` fetches and caches a whole week per menu server-side (Nutrislice has no CORS). The BLC cafe (`source: "square"`) instead has one fixed menu from its Square Online store (`lib/square-menu.ts`), the same every day and never snapshotted; its dishes get negative food ids (hashed Square ids) so they share `dishes.nutrislice_food_id` with Nutrislice's positive ids. The Student Center (slug `stuce`, `source: "transact"`) works the same way, but its stalls only sell through Transact Mobile Ordering (no public API), so their menus are kept by hand in `lib/stuce-menu.ts` (copied from weborder.transactcampus.com/87/<location id>); one tab per stall, each with its own hours in `lib/hours.ts`. Ingredients are left out of the menu payload and fetched on demand by `app/(app)/dining/[slug]/details/route.ts`. What's being served now comes from each hall's posted hours, hardcoded in `lib/hours.ts` (update them when Hopkins Dining changes them; holidays need nothing, since Nutrislice posts no menu).

**Log → rank flow** (details in [features/ranking/README.md](features/ranking/README.md)):
1. On `/dining/[slug]` (`/dining` is an overview of every hall: a campus map, `features/dining/map/`, over a list), "Rate →" on the plate bar saves **nothing**: the picked meal goes to `/rank` as a draft in sessionStorage (`features/ranking/draft.ts`). The photo and caption are added on `/rank`'s first step. A dish's ⋯ sheet also has "I had this · rank it" (just that dish) while the plate is empty. Each meal tab keeps its own plate. Any browsable day up to today can be logged (`canLogOn` in `lib/dates.ts`, mirrored by `log_meal`); the meal is saved on the menu's day.
2. `/rank` (`RankDraft`): pick a verdict (liked/fine/disliked), then binary-insert against past plates in that group (`insertion.ts`). On the last answer, `logAndRankMealAction` re-fetches the menu on the server (the browser sends only Nutrislice food ids), upserts dishes with the admin client, then calls `log_meal` and `rank_plate` as the user, soft-deleting the meal if ranking fails. So a meal is never posted unranked, and leaving mid-ranking saves nothing.
3. Scores are banded by verdict (liked 7–10, fine 4–7, disliked 0–4) and re-spread across the band whenever a group changes, so `plate_rankings.score` always matches list order. `dish_scores` averages plate scores across all users.
4. Legacy: meals saved unranked before this flow are unranked while any `meal_dishes.rank_status` is `pending`; the Log page shows "A plate to rank", which opens `/rank?meal=<id>`.

The rank flow animates with React's `<ViewTransition>` (your plate's name glides between steps; CSS in `app/globals.css`). React holds a view transition until new images load, so per-tap updates (each comparison) are plain state updates, not transitions.

Ranking is per plate since 2026-11-26. The old per-dish tables (`rankings`, `comparisons`, `rank_dish`) and `dishes.rankable` still exist but the app no longer uses them.

**Styling.** Warm paper and ink (`--background`, `--panel`, warm gray scale in `app/globals.css`); verdict colors are `liked`/`fine`/`disliked` utilities. One font everywhere: Geist (`font-sans`). `font-serif` marks big moments (titles, dish and plate names, scores) and is Geist too. Tailwind 4 via the Turbopack loader. Dark mode follows `data-theme` on `<html>` (toggle), not the OS. `app/globals.css` remaps many light utility classes (`bg-white`, gray scale, tints) under `[data-theme="dark"]`, so existing components get dark mode automatically; new components may use `dark:`.

**Deployment.** Vercel, region `pdx1` (next to Supabase in `us-west-2`) because every page makes several DB calls. Images are allowed only from the Supabase `avatars` and `meal-photos` public buckets (`next.config.ts`).
