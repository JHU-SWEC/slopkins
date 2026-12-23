# Slopkins

A Beli-style app for Johns Hopkins students on the meal plan. Students rank their dining hall plates by answering "which plate was better?", see what's on today's menu with the best dishes first, and follow friends to see what they ate.

Built by JHU-SWEC (HopBuilds). Deadline: **Dec 11, 2026**. Full plan: [docs/project-plan.md](docs/project-plan.md).

## Why

- It's all slop: hard to pick out healthy food and eat clean.
- Dining halls get busy and lines get long.
- Freshmen learn what's good through trial and error.

## Scope

- **Dining halls:** FFC (Fresh Food Cafe), Nolan's on 33rd, Levering Kitchens
- **Users:** students on the JHU meal plan
- **Data:** the public [Nutrislice](https://hopkinsdining.api.nutrislice.com/menu/api/schools/) menu API

## Stack

- [Next.js 16](https://nextjs.org) (App Router) with React 19, TypeScript and Tailwind 4
- `cacheComponents` and `partialPrefetching` are on. APIs differ from older Next versions, so read `node_modules/next/dist/docs/` before writing Next code (see [AGENTS.md](AGENTS.md)).
- [Supabase](https://supabase.com): Postgres, Auth and Storage, via `@supabase/ssr`
- Hosted on Vercel. Server code runs in `pdx1` (Portland, set in `vercel.json`) to sit next to the Supabase project in `us-west-2`; every page makes several database calls, so a cross-country region adds up fast.

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` in the repo root. Get the values from a teammate; never commit this file.

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
   SUPABASE_SECRET_KEY=...
   ```

   `SUPABASE_SECRET_KEY` lets the server record dishes from Nutrislice when someone logs a meal (`lib/supabase/admin.ts`). Without it, logging a meal shows an error. Server-only secrets like this must never use the `NEXT_PUBLIC_` prefix. That prefix ships the value to the browser.

   Only needed for some features, all server-only:

   | Variable | For |
   | --- | --- |
   | `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Telling Apple when someone deletes their account. The key is the Sign in with Apple `.p8` file's text. |
   | `APPLE_BUNDLE_ID`, `APPLE_SERVICES_ID` | What those logins were made for: the iPhone app's bundle id and the website's Services ID. With `APPLE_SERVICES_ID` set, the website shows its Apple button. `APPLE_BUNDLE_ID` and `APPLE_TEAM_ID` also let the website's links open in the app. |
   | `PUSH_WEBHOOK_SECRET` | Sending the iPhone app's notifications: the database signs its calls to `/api/internal/push` with it ([setup](apps/mobile/README.md#push-setup)). |
   | `EXPO_ACCESS_TOKEN` | Optional. Set it if the Expo project requires a token to send pushes. |

3. Run the dev server and open http://localhost:3000:

   ```bash
   npm run dev
   ```

Sign in with Google to use the app. Pages like the feed show a log-in prompt when you're signed out.

## Project layout

```
app/
  page.tsx              Google sign-in (/login shows the same screen)
  auth/                 OAuth callback and error page
  (app)/                screens with the bottom nav; each page handles signed-out visitors
    feed/ dining/ rank/ profile/ activity/ search/ u/[username]/
    my-list/            redirects to your profile's Rankings tab
features/
  ranking/              log + rank flow: binary insertion, band scores, queries, actions
  feed/                 feed posts, likes, comments, saves, edit/delete
  auth-social/          sign-in, profiles, follows, search, notifications
  push/                 sends the iPhone app's notifications
  tour/                 optional guided tour
  dining/               feature notes
lib/
  supabase/             browser, server, admin (secret key) and proxy clients
  menus.ts              fetches and caches Nutrislice menus (server-only)
packages/core/          plain TypeScript the website shares with the iPhone app: halls, hours, dates,
                        ranking rules, queries, name rules, generated DB types. Most of lib/ and
                        features/*/queries.ts just re-export it.
apps/mobile/            the iPhone app (Expo); see its README
supabase/migrations/    database migrations
docs/                   project plan, schema, UI/UX roadmap, to-do
proxy.ts                refreshes the Supabase session; gives new accounts a username
```

## Docs

- [Project plan](docs/project-plan.md): team, goals, stretch goals, marketing
- [Database schema](docs/database-schema.md) and [diagram](docs/schema-diagram.md)
- [To-do](docs/todo.md): next features, in order
- [UI/UX roadmap](docs/ux-roadmap.md): planned UI and UX improvements, by phase
- [iOS app plan](docs/ios-app-plan.md): design doc for a native iPhone app on the App Store
- [App Store listing and release](docs/app-store-listing.md): what to enter, what to check, what to watch

## Workflow

- Branch off `main` and open a PR. Don't push straight to `main`.
- **Database changes:**
  - Create each change with `npx supabase@2 migration new <name>` on your branch, and include the regenerated `packages/core/src/database.types.ts` in the same PR.
  - Migrations are pushed to the shared Supabase project only from `main`, after merge.
  - Never edit a migration that has already been applied. Write a new one.
  - Don't change the schema in the Supabase dashboard.
  - After the `text_filter` migration reaches a project, fill its word list once: `npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts`. Until then the filter refuses nothing. Run it again when `obscenity` is updated.
- Before opening a PR, run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. If you touched the database or `/api/v1`, also run the tests in [tests/api](tests/api/README.md).
