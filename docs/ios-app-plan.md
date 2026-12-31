# Slopkins for iOS: design doc

**Status:** proposal, December 23, 2026. Nothing here is built yet. Code references are to `main` at `ca94eb3`.

## Summary

Build a native iPhone app with Expo in this repo, sharing TypeScript logic with the web app and using the same Supabase project. Aim for the App Store in mid-April 2027, with a go or no-go decision on April 2.

- **Most of the backend is ready.** Supabase already serves the feed, profiles, rankings and notifications to any signed-in client, and blocking and reporting are live. A small API covers what only the web server can do: menus, logging a meal, saving a dish, sending reports and deleting an account.
- **App Review sets the rest of the scope.** Still missing are Sign in with Apple, account deletion inside the app, a filter on captions and comments, and a terms page. These improve the website too, so they ship there first.
- **The layout works.** On a copy of the repo, the web app still built with a shared package, and an Expo app bundled for iOS using the same ranking code. The text filter, push-token and log-and-rank SQL passed its checks on Postgres.
- **Staffing is the tightest limit.** The work comes to at least 8 to 11 full-time weeks, or about four or five people at ten hours a week.
- **Running cost** is $99 a year for Apple, which may be waived. Expo's free plan should cover the beta.

**Start now, because others control the timing:** confirm the terms for using the menu data, ask JHU about the name, and settle who owns the Apple developer account.

## Goals, non-goals and constraints

The first release puts the daily loop on the phone: see the menu, log a plate, rank it, see what friends ate.

### Goals

- An iPhone app on the public App Store, free, in the same repo as the web app.
- Same accounts, same data, same scores as the web. A plate logged on the phone appears on the website at once.
- Three things the website does less well: a fast camera-to-rank flow, push notifications, and links that open in the app.
- Safety features ship to the web and the app together.
- Web development carries on unchanged for anyone not working on the app.

### Non-goals for 1.0

- **Android.** The chosen stack leaves it open, but it adds a second store, a second review and a second set of devices to test.
- **iPad layout.** The app runs on iPad in iPhone size.
- **Offline logging.** Ranking needs the current list and the server checks the menu, so logging needs a connection.
- **Plate scanner** ([food-recognition-plan.md](food-recognition-plan.md)). It runs a 64 MB model in the browser and would need a native port.
- **Extras that stay on the web:** Build a plate, the winter skin, loot rarity scores, choosing featured badges, email invites and the guided tour.
- Payments, ads and tracking.

### Constraints

- **Old versions live on.** A phone can run a build that is months old, so database and API changes must stay compatible with released apps. The web has never needed this.
- **The website moves fast.** `main` gained 227 commits in the first two weeks of December. The app follows the screen list below, not every new web feature.
- **The repo is public.** Signing keys, the Apple `.p8` key and the blocked-word list stay out of it.
- **April 2027 toolchain cutoff.** From April 2027, uploads must be [built with the iOS 27 SDK and target iOS 15 or later](https://developer.apple.com/app-store/submissions/).
- **Few automated checks.** There are seven test files, but no npm script or CI job runs them. Shared code used by two clients needs more than that.

## Where the web app stands today

Most of the backend is ready for a phone client. Nearly all reads and most writes already go through Supabase with row-level security (RLS), so an app holding a user's session can make the same calls.

### What a phone can and can't call

| Capability | How the web does it | From the app |
| --- | --- | --- |
| Feed, posts, comments, profile, rankings, eatmap, bookmarks, leaderboard | Paged RPCs (`get_feed_page`, `get_post_detail_v2`, `get_comments_page`, `get_rankings_page`, …) | Works as is |
| Like, comment, reply, mention, tag, follow, block, save a plate, edit or delete a post | Server Actions that wrap one RLS-checked insert, delete or RPC | Works by calling Supabase directly |
| Upload meal photo or avatar | Browser uploads to the `meal-photos` and `avatars` buckets | Works as is; the shrink step needs a native version |
| Follow, like, comment and tag notifications, unread count, "seen" state | `get_activity_page`, `count_activity_events`, `activity_seen` table | Works as is |
| "Your favorite is on the menu" notifications | `readFavorites` matches favorites to today's menus on the server | **Needs an API route** |
| Menus and hall status | `lib/menus.ts`, server-only; `menu_snapshots` is closed to users | **Needs an API route** |
| Log and rank a meal | `logAndRankMealAction` adds dishes with the secret key | **Needs an API route** |
| Want to Try or favorite a dish on a menu | `setWantToTryAction`, `setFavoriteAction`, same reason | **Needs an API route** |
| Report a post, comment or profile | `report_content` saves it; the Server Action emails the team | **Needs an API route**, or nobody gets the email |
| Report raw meat | Server checks the menu, then writes with the secret key | **Needs an API route** |

Two details to know:

- **Server Actions are not an API.** Next.js generates their ids at build time, so an app already installed on phones would break on the next web deploy. The app must never call them.
- **The JSON routes that exist today** (`/feed/more`, `/activity/panel/v2`, `/dining/[slug]/details` and others) read the session from cookies and change along with the web pages. The app needs its own versioned routes.

### What Apple requires

| Requirement | Today |
| --- | --- |
| Blocking a user | Done (`block_user`, #113) |
| Reporting posts, comments and people | Done, emailed to the team |
| Published contact details | Done (Send feedback, address in `/privacy`) |
| Privacy policy | Done; needs additions for the app |
| Account deletion inside the app | Missing: people email the team today |
| A second login option beside Google | Missing |
| A filter on what people post | Partly: `name-rules.ts` covers usernames and display names only |
| Terms of use | Missing |

### Existing bug to fix first

**Removed photos still show in places.** `remove_meal_photo` sets `photo_deleted_at`, and the paged RPCs respect it. In `features/ranking/queries.ts`, `getRankedToday` (Explore), `getRankedPlates` (the comparison cards) and `MEAL_COLUMNS` (an old plate opened in `/rank`) read `photo_path` without checking it.

## Approach: Expo and React Native

Build the app with Expo (React Native) in this repo, sharing TypeScript logic with the web. It is the only option that is both a real native app and reuses the team's code and skills.

| Option | Reuses | Native feel | App Review risk | Verdict |
| --- | --- | --- | --- | --- |
| **Expo / React Native** | Types, queries, ranking logic, date and score rules | High: native navigation, camera, haptics, push | Low | **Chosen** |
| Web view wrapper (Capacitor) | The whole website | Low | High: Apple wants apps that go "[beyond a repackaged website](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)" | Rejected |
| Native SwiftUI | Database only | Highest | Low | Rejected |
| Installable web app (roadmap item 36) | The whole website | Medium | None: it isn't on the App Store | Doesn't meet the goal |

**Why not a wrapper.** It looks cheapest, but the site renders on a server, so the wrapper would load a remote website. That is the pattern Apple's rule targets. Google also refuses sign-in inside embedded web views, so login would need native work anyway.

**Why not SwiftUI.** The ranking search, score bands, menu rules and every query would be written and maintained twice. All of the current code is TypeScript, and every developer would need a Mac.

### What a trial build showed

The layout below was tried on a copy of `main` at `ca94eb3` with a one-screen app:

- The web app and Expo SDK 58 both use React 19.3.0, so npm installs a single copy.
- `next build` and `tsc` pass with halls, dates, database types and the ranking logic moved to a shared package and re-exported from the old paths. The seven test files pass too.
- The iOS JavaScript bundle builds with that same shared code (2.4 MB) with no custom Metro config.
- Vercel can skip the app's dependencies: installing only the web and shared package left no Expo or React Native packages, and the web still built.

The trial did not compile a native binary, run on an iPhone, or sign in.

## Architecture and repo layout

The app is a second client of the same Supabase project. It calls Supabase directly for anything RLS already protects, and calls a small new API on the web server for the few jobs that need a server.

```mermaid
flowchart LR
  app["<b>iPhone app (new)</b><br/>apps/mobile, built with Expo<br/>shares packages/core"]
  subgraph vercel["Next.js on Vercel"]
    web["Pages and Server Actions<br/>the website, as today"]
    api["<b>/api/v1 (new)</b><br/>menus, log and rank, save a dish,<br/>reports, delete account"]
  end
  subgraph supabase["Supabase"]
    auth["Auth<br/>Google, plus Apple (new)"]
    db["Postgres<br/>RLS and RPCs"]
    storage["Storage<br/>meal photos, avatars"]
  end
  menus["Menu sources<br/>Nutrislice, Square"]
  push["Expo push, then Apple push (new)"]

  app -- "feed, likes, comments, profile" --> db
  app -- "sign-in" --> auth
  app -- "photo uploads" --> storage
  app -- "menus, logging, deletion" --> api
  api -- "as the user; secret key only where needed" --> supabase
  web --> supabase
  api --> menus
  db -- "webhook" --> api
  api -- "notifications" --> push
  push --> app
```

Direct calls keep the app fast and the API small. The server is needed only to read menus, to write with the secret key, to send email and push, and to delete accounts.

### Repo layout

```
app/  features/  lib/        the web app, where it is today
  app/api/v1/                new: routes for the app
apps/
  mobile/                    new: the Expo app
    app/                     screens (Expo Router)
    components/  lib/        native UI, Supabase client, query hooks
    app.config.ts  eas.json  app identity and build profiles
packages/
  core/                      new: plain TypeScript used by both
supabase/migrations/         shared, as today
```

The web app stays at the repo root. Moving it to `apps/web` would be tidier, but it would touch every file, break open branches and change the Vercel setup, for no user benefit.

### What moves to `packages/core`

| Moves | Stays in the web app |
| --- | --- |
| `lib/halls.ts`, `hours.ts`, `dates.ts`, `nutrition.ts`, `page-cursor.ts`, `pagination.ts`, `database.types.ts` | `lib/menus.ts` and the menu parsers, `lib/supabase/*` clients |
| `features/ranking/` `insertion`, `score`, `format`, `types`, `eatmap-data`, `queries`, `pages` | `actions.ts`, `draft.ts`, `photo.ts` (canvas) |
| `features/feed/plate-title.ts`; queries for feed, social, profile and social activity | All components |
| `name-rules.ts`, `profile/shared.ts`, `giveDefaultUsername` from `lib/supabase/onboarding.ts` | Cookie constants, menu matching for favorites |

Rules that keep this safe:

- **Old paths stay as one-line re-exports,** so no web import changes and open branches still merge. Do the move in one quick pull request, because this code changes daily.
- **Core never imports React, Next, Expo or `process.env`.** `avatarSrc` and `mealPhotoSrc` take the Supabase URL as an argument, and thin wrappers keep today's signatures.
- **Three files need untangling first.**
  - `lib/nutrition.ts` takes its types from `lib/menus.ts`, which is server-only. The types already live in `lib/menu-parse.ts`, so move them to core.
  - `profile/shared.ts` also holds the cookie constants, which read `process.env`. Split those out.
  - The activity queries import `getFavorites`, which loads menus. Leave that part on the server.
- **Core depends on `obscenity`,** because `name-rules.ts` uses it. It is plain JavaScript.
- **`sentimentScore` still mirrors the SQL `sentiment_score`.** One TypeScript copy serves both clients, so there are still only two copies to keep in step.

### Config changes at the root

| File | Change | Why |
| --- | --- | --- |
| `package.json` | `"workspaces": ["apps/*", "packages/*"]` | One lockfile, one React |
| `tsconfig.json` | Exclude `apps` and `packages` | Each has its own config |
| `app/globals.css` | `@source not "../apps"` | Stops Tailwind scanning app code |
| `vercel.json` | `installCommand`: `npm ci --workspace=packages/core --include-workspace-root` | Skips Expo packages on web deploys |
| `vercel.json` | `ignoreCommand` that skips commits touching only `apps/mobile` | No web deploy for app-only changes |
| `.github/workflows/embed-dishes.yml`, `retrain-plate-scan.yml` | Same install flags as Vercel wherever they run `npm ci` | The menu sync runs many times a day and doesn't need Expo |
| `.github/workflows/check.yml` | Add the app's lint and typecheck, and run the tests | It covers only the web app's lint and typecheck |

### Main libraries

| Need | Choice | Reason |
| --- | --- | --- |
| Framework | Expo SDK 58, or 59 once npm marks it `latest` | Both ship React 19.3.0, the web's version |
| Navigation | Expo Router | File-based routes like Next, with deep links built in |
| Server data | TanStack Query | Caching, retries, optimistic likes; replaces Server Components and `refresh()` |
| Styling | React Native `StyleSheet` with a small theme file | Web classes and `globals.css` dark-mode overrides don't carry over, so Tailwind saves little |
| Images | `expo-image` | Disk cache, and smooth photo swaps while ranking |
| Session storage | `expo-secure-store` | Keeps the login in the iOS Keychain |

## Backend and API changes

The app needs ten API routes and four migrations. All of them ship before the app does.

### API routes

| Route | Does | Login |
| --- | --- | --- |
| `GET /api/v1/config` | Minimum supported app version, and a message to show if it's too old | No |
| `GET /api/v1/halls` | Each hall's status now and its top dish, from `hallStatus` and `topPicks` | No |
| `GET /api/v1/halls/[slug]/menus?date=` | `listMenus(getMenus(...))` for one browsable day (last week to next week) | No |
| `GET /api/v1/halls/[slug]/dishes/[foodId]?date=` | Ingredients, same logic as `/dining/[slug]/details` | Yes, as on the web |
| `GET /api/v1/activity/favorites` | Favorites on today's menus, for the notifications screen and badge | Yes |
| `POST /api/v1/meals` | Log and rank a meal in one step | Yes |
| `POST /api/v1/saved-dishes` | Add to Want to Try or Favorites; removing goes straight to Supabase | Yes |
| `POST /api/v1/reports` | `report_content`, then the email to the team | Yes |
| `POST /api/v1/raw-meat-reports` | Report a dish on today's menu; undo goes straight to Supabase | Yes |
| `DELETE /api/v1/account` | Delete the account and everything in it | Yes |

Conventions:

- **Shared logic, two doors.** The bodies of the matching Server Actions move to plain server functions that take `{ supabase, userId }`. The Server Action and the route both call them.
- **Login.** The app sends its Supabase access token as `Authorization: Bearer`. A new `lib/supabase/token.ts` checks it with `getClaims(token)` and builds a client that acts as that user, so RLS still applies.
  - The routes read only that header. They ignore cookies and send no CORS headers, so another website can't use a visitor's login.
  - Any failed check returns 401. `getClaims` throws on some malformed tokens, so catch that too.
  - `getClaims` can't tell that an account was deleted or signed out until the token expires, up to an hour later. The delete route therefore uses `getUser`, which asks Supabase.
- **Errors** are `{ "error": { "code", "message" } }` with a real HTTP status. The app switches on `code` and shows `message`.
- **Limits.** Reports are already capped at 20 a day per person, and raw meat at one per dish per day. New meals get a cap of 30 a day, so a script can't flood the feed.
- **`proxy.ts`** excludes `api/v1/` from its matcher, since these routes use no cookies.
- **Caching.** Menu responses carry only public data, so a 30-second shared cache is safe. Every route that needs a login answers with `Cache-Control: private, no-store`.

### Logging a meal from a phone

```json
POST /api/v1/meals
{
  "clientId": "6f0c…",
  "hallSlug": "ffc",
  "menuTypeSlug": "hopkins-cafe-lunch",
  "serviceDate": "2027-04-12",
  "foodIds": [101, 202],
  "dishSources": { "101": { "tab": "hopkins-cafe-lunch", "station": "Omelet Bar" } },
  "photoPath": "<user id>/1766500000000.jpg",
  "caption": "solid",
  "customTitle": null,
  "tagged": ["<profile id>"],
  "sentiment": "liked",
  "above": 388,
  "below": 401
}
→ 201 { "mealId": 412, "list": [ … ] }
```

This is today's `logAndRankMealAction` input with two changes: `clientId` is new, and `above` and `below` replace `position`. The scanner's `scan` field is left out, since the scanner isn't in 1.0. The changes solve problems the web rarely hits:

- **Lost replies.** If the connection drops after the save, the app retries and would post twice. `clientId` is made once per draft and reused on retry. A new `meals.client_id`, unique per user, makes the retry return the first meal.
- **A stale list.** If the user ranks or moves a plate on the web mid-flow, a position number can point at the wrong place, even when the list is the same length. So the app sends the two plates the comparisons ended between, or `null` at either end. If they are no longer side by side, the server answers `409 list_changed`. The app reloads the list and repeats the comparisons.
- **A retry after deleting the post.** The user may have deleted the first meal on the web. The save then hits the unique index and answers `409 already_saved`, and the app drops the draft.

A new RPC, `log_and_rank_meal`, does the retry check, the neighbor check, `log_meal` and `rank_plate` in one transaction. It replaces the current save, then soft-delete on failure, for both clients. Four rules for writing it:

- **Lock per user.** It takes an advisory lock for the user first, and `rank_plate` takes the same one. Two saves at once would otherwise both read the old order.
- **Run as the caller** (`security invoker`), like `log_meal`. As the table owner it would skip RLS, and could tag someone who has blocked the user.
- **Titles stay a server step.** The plate-title sources are checked against the real menu and written with the secret key, so they can't be a parameter that users fill in. The route repeats that write on a retry, in case the first attempt died before it. `client_id` is publicly readable like the rest of `meals`, so every lookup and that write must also match the user's id.
- **Put limits on the table, not in the RPC.** An insert trigger on `meals` checks the daily cap, the allowed days and that the photo is in the user's own folder. It then covers every way a meal can be written.

`log_meal` runs as the caller, so users must keep their insert permission on `meals` and `meal_dishes`. Revoking it stops the website from logging meals.

### Migrations

| Migration | Adds |
| --- | --- |
| `text_filter` | `blocked_terms`, one trigger function, triggers on `meals`, `meal_comments`, `plate_rankings` and `profiles` |
| `log_and_rank_meal` | The RPC, `meals.client_id`, a client id parameter on `log_meal`, the lock in `rank_plate`, and the insert trigger with the limits |
| `keep_reports` | `content_reports.reporter_id` becomes nullable, with `on delete set null` |
| `push_notifications` | `push_tokens`, `push_settings`, `notification_outbox`, `register_push_token`, and a sweep job for unsent rows |

### Keeping the website working

The website already works well on phones, and most people will keep using it there. Migrations also go live before the matching web build, and open tabs keep running old code. So each change below has to work with the website as it is today.

| Change | What could break | Rule |
| --- | --- | --- |
| Text filter | Old posts that contain a blocked word couldn't be deleted, and lists holding an old ranking note couldn't be re-ranked | Check a field only when its text changes |
| Text filter on names | A new account whose name is refused would stay hidden for good | On `SK001`, `giveDefaultUsername` falls back to "diner", with a number if that's taken |
| New `log_meal` parameter | Two versions side by side make the website's call ambiguous, so logging stops | Drop the old version in the same migration, and give the new parameter a default |
| `above` and `below` in place of `position` | The website, including open tabs, sends `position` | The Server Action keeps accepting `position` and looks up the two neighbors itself; the web rank screens don't change |
| Push triggers | An error in one would undo the comment, like or follow that fired it | Catch every error inside the trigger; a push may be lost, the comment may not |
| `packages/core` | One index file would pull the blocked-word library into every page | Import each file by its own path, and compare page sizes before and after |
| Reports without a reporter | The team's report query joins on the reporter and would skip them | Change it to a left join, in the safety README |
| Sign-out | The website signs the user out everywhere, which would include the phone | Both clients sign out with `scope: "local"` |

### Blocking and reports

Both exist ([safety README](../features/auth-social/safety/README.md)). The app adds native menus for them, plus a Blocked people list in Settings, which `user_blocks` already allows.

Apple also expects timely responses, without giving a deadline. Our own target: decide each report within 24 hours, and name two people who share the inbox.

### Text filter

A trigger rejects blocked words in every text field other people can see: captions, custom titles, comments, ranking notes (`plate_rankings.comment`), usernames, display names, majors and bios. It runs in the database, so every client and app version gets the same rule.

- It matches whole words after dropping case and punctuation, so "cumin" and "class" pass.
- It checks a field only when its text changes, so older posts can still be deleted, re-ranked and edited.
- It raises error code `SK001`, which both clients turn into a friendly message.
- `scripts/seed-blocked-terms.ts` fills the table from the `obscenity` package the web already uses. The words never appear in this public repo, and users can't read the table.
- `name-rules.ts` keeps its stricter lookalike checks. Its reserved names ("admin", "jhu") go in the same table, flagged to apply to usernames and display names only.
- Spelling tricks such as "b.a.d" still get through, and photos aren't checked at all. Reports are the backstop for both.

### What was checked

The text filter, push-token and `log_and_rank_meal` SQL ran on Postgres 16 on top of all 58 migrations, with stand-ins for `pg_cron` and Supabase's `auth` and `storage` schemas:

- Blocked words were refused in a comment, a custom title, a bio and a display name. A reserved name was refused as a display name but allowed in a comment.
- A push token moved to the new account when a second person signed in, and nobody could read the token table.
- Six simultaneous retries with one `clientId` created one meal. Five simultaneous saves to the same empty group let one through and refused four.
- After a plate was moved on "the web", a save between two plates that were still neighbors landed correctly, and one between plates that weren't was refused with nothing saved.
- With an old post, comment, bio and ranking note that each held a blocked word, a filter that ran on every update blocked deleting, re-ranking and profile changes. Checking only changed text let all of them through and still refused a new bad comment.
- Adding the new `log_meal` beside the old one broke the website's current call. Dropping the old one first kept it working.
- Forty simultaneous meals stopped at the 30-meal cap. Backdated meals and photos from someone else's folder were refused.
- A failing push trigger blocked a comment. With its errors caught, the comment went through.
- After one account registered 50 push tokens, only the newest 10 remained.
- The existing block hid posts, and deleting a user removed their meals, rankings and blocks.

These ran in plain Postgres, not through Supabase's API. The webhook, the sending of pushes and the photo purge are design only.

### Living with old app versions

- **Expand, then contract.** Add columns, parameters and routes freely. Remove or rename only once `/api/v1/config` has retired every app version that uses them.
- **RPCs are now a public contract.** `log_meal` has been dropped and recreated with new parameters several times. Once the app ships, every new parameter needs a default, and changes to returned JSON may only add fields.
- A breaking API change becomes `/api/v2`, and `/api/v1` stays up.
- New values reach old apps. Shared code must skip a notification kind, meal or hall it doesn't know.

## Auth and account lifecycle

The app offers Sign in with Apple and Continue with Google, both ending in a normal Supabase session. Menus and scores stay open without an account, as on the web.

### Why Apple sign-in is required

Apple says an app that uses Google sign-in must also [offer an equivalent login](https://developer.apple.com/app-store/review/guidelines/#login-services) that collects only name and email and lets people hide their email. Sign in with Apple meets that. There is an exemption for education apps that require an existing school account. Slopkins accepts any Google account, so it doesn't apply.

### Sign-in flows

**Apple (native sheet)**

1. Make a random nonce, and pass its SHA-256 hash to `expo-apple-authentication`.
2. Apple returns an identity token.
3. Call `supabase.auth.signInWithIdToken({ provider: "apple", token, nonce })` with the raw nonce.
4. Keep the person's name if Apple sent one, for the next step. It comes only on the first sign-in.

**Google (system browser)**

1. Call `signInWithOAuth` with `skipBrowserRedirect` and `redirectTo: "slopkins://auth/callback"`.
2. Open the URL in the iOS sign-in sheet with `expo-web-browser`.
3. Exchange the returned code for a session.

This reuses today's Google setup and adds no native Google SDK. Three settings keep it safe:

- **Turn PKCE on.** Create the client with `flowType: "pkce"`. The default is `implicit`, which puts the login tokens in the return link itself. With PKCE, a code caught by another app is useless.
- **Check that it uses SHA-256.** Without WebCrypto, which React Native may lack, `auth-js` falls back to a weaker `plain` mode and only logs a warning.
- **Accept a login only from the sign-in sheet.** The app ignores `slopkins://auth/callback` links that arrive any other way. Supabase's redirect list gets that exact address, with no wildcard.

### Giving a new account its username

On the web, `proxy.ts` calls `giveDefaultUsername` on the first visit, and the account stays hidden until that succeeds. An app user may never visit the website, so the app calls the same shared function right after sign-in and retries on the next launch if it fails.

Two cases need care with Apple:

- Pass in the name Apple sent, because it isn't in the account's metadata.
- Don't build a username from an Apple private-relay address, which is random characters. Fall back to "diner", with a number if that's taken, then offer Edit profile.

### Avoiding duplicate accounts

An existing user who taps Apple on their phone and hides their email gets a new, empty account. Three measures reduce this:

- The sign-in screen says "Already use Slopkins on the web? Continue with Google."
- A new account sees one welcome card with its username and a "Wrong account? Switch" button.
- Settings lets a signed-in user add Apple or Google to their account. `linkIdentity` in the installed `supabase-js` accepts an identity token; it needs manual linking turned on in Supabase.

The website also needs an Apple button. Without it, anyone who joins on the phone with Apple can't use the web. Web sign-in needs an Apple Services ID and a client secret that expires, so its renewal goes on the team calendar.

### Invites

The website credits an inviter through a cookie, which the app can't see. Two additions keep the credit:

- An invite link opens the app if it's already installed, and the app holds the code until sign-in.
- Someone who installs the app first can tap "Have an invite link?" on the sign-in screen and paste it.

Either way, the app passes the code to `giveDefaultUsername`, which records it only while naming a new account.

### Session handling

- Store the session in the Keychain. Split it across several entries, because it can be larger than the size one entry handles reliably.
- Keychain items survive uninstalling. On first launch after an install, clear them so a new owner of the phone isn't signed in.
- Start token refresh when the app comes to the foreground and stop it in the background.
- On sign-out, delete the push token first, then the session and all cached data. Use `scope: "local"`, so signing out on one device leaves the others signed in. The website's `logOut` needs the same change, because today it ends every session.

### Deleting an account

Apple requires deletion inside the app, covering [the whole account and the content the user shared](https://developer.apple.com/support/offering-account-deletion-in-your-app/). Deactivation isn't enough. The same button goes on the website, replacing the email request in the privacy policy.

1. The user opens Settings, taps Delete account, reads what will be lost, and types their username.
2. They sign in again with Apple or Google, whichever the account uses. If that turns out to be a different account, the app stops.
3. The server checks the token with `getUser` and takes the user id only from it. It refuses if the last sign-in was over 10 minutes ago, so a borrowed phone or a stolen token isn't enough. It reads that time from the token's `amr` entry, because the issue time resets on every refresh.
4. For Apple users, the server exchanges the fresh code from step 2 and revokes it, so no long-lived Apple tokens are stored. On the website, Supabase uses the code itself, so check what it hands back to revoke with.
5. The server removes every file under the user's folder in `avatars` and `meal-photos`, through the Storage API. This comes first because Supabase refuses to delete a user who still owns files.
6. The server calls `auth.admin.deleteUser`. User tables cascade from `profiles`; feedback notes stay, with the user id cleared. Invite email records hold a bare user id, and an hourly job already deletes them after a day.
7. The client clears its data and confirms. The website must sign out and clear its cookies, or it would look signed in for up to an hour.

If a step fails, the user can start again. The server steps are safe to repeat, and signing in again gives a new Apple code, because each works once. If Apple's revoke call fails, log it and carry on with the deletion. Access tokens last up to an hour, but writes with one fail because the profile row is gone. Photo uploads don't check for a profile, so the purge job below also clears folders with no owner.

**Keep reports made by the person who leaves.** `content_reports.reporter_id` cascades today, so deleting an account would also erase its open reports about other people's posts. Change it to `on delete set null`. Reports about the deleted account stay too (`keep_reported_content`): each keeps a copy of the reported text and whose it was, so deleting an account doesn't get anyone out of an open report. The privacy policy should say that the team's inbox keeps a copy.

**Deleted posts keep their photos today.** Soft delete hides the row while the file stays at its public URL, and removing just the photo works the same way. A weekly job should purge both kinds after 30 days, and the privacy policy should state that window. The job deletes a file only if it sits in the post owner's own folder and no live post uses it. Otherwise one person's deleted post could remove another person's photo.

## Screens and native features

The app keeps the website's four phone tabs (Home, Explore, Menus, Profile) and the bell at the top right, so nobody has to relearn it.

### Screens in 1.0

| Screen | Matches on the web | What changes on the phone |
| --- | --- | --- |
| Sign in | `/` | Apple and Google buttons, "Have an invite link?", and "Just browse the menus" |
| Home | `/feed` | Pull to refresh, endless scroll |
| Post | `/post/[id]` | Replies, mentions and tagged friends included |
| Explore | `/explore` | Same search for people and dishes, ranked today, leaderboard, Slop of the Week |
| Menus | `/dining` | A list of the five halls; the campus map can follow later |
| Hall menu | `/dining/[slug]` | Native list with sticky station headers; nutrition opens as a sheet; raw meat alerts shown |
| Rank | `/rank` | Full screen: camera one tap away on the first step, haptics on each choice |
| Notifications | `/activity` | Same items; tapping one opens the post |
| Profile and edit profile | `/profile`, `/u/[username]` | Same tabs, eatmap and badges included |
| Settings | More menu | Theme, notifications, linked logins, blocked people, privacy, terms, email the team, delete account |

A new phone user gets one hint on the Menus tab in place of the tour.

### Log and rank flow

Ranking uses the shared `insertion.ts` search, so both clients ask the same questions in the same order.

1. The user picks dishes on a menu, for today or an earlier day `canLogOn` allows. The app keeps a draft on the phone, one plate per meal tab.
2. Rate opens the rank screen. Adding a photo starts its upload in the background.
3. The user picks liked, fine or disliked. The app has already loaded the ranked list and the first photos to compare.
4. "Which plate was better?" repeats until the spot is known.
5. The app sends `POST /api/v1/meals` and shows the score with confetti.

Details that differ from the web:

- **The draft survives the app being closed.** It is dropped once `canLogOn` no longer accepts its day.
- **If saving fails,** the answers are kept and Retry sends the same `clientId`.
- **Leaving halfway** still saves nothing to the server.

### Photos

- Use the system photo picker, which needs no library permission. Ask for the camera only when the user taps Take photo.
- Shrink to 1,600 px on the longest side at JPEG quality 0.82, matching `photo.ts`. This also turns iPhone HEIC files into JPEG.
- Check that the output holds no GPS data. The bucket is public, so a location left in a photo would be public too.
- Name files `<user id>/<timestamp>.jpg`, the shape the server accepts (`MEAL_PHOTO_PATH`).

### Push notifications

| Event | Default | Opens |
| --- | --- | --- |
| Someone comments on your plate, replies to you or mentions you | On | The post, at that comment |
| Someone tags you in a meal | On | The post |
| Someone follows you | On | Their profile |
| Someone likes or saves your plate | Off | The post |

Database triggers add a row to `notification_outbox`. A Supabase webhook calls an internal route on the web server, which sends through Expo's push service and deletes tokens that have expired.

- **Lock the webhook route.** Its URL is public, so it must require a shared secret in a header, compared in constant time. It uses only the row id from the request, then reads the outbox row itself. A forged call can't send made-up text.
- **Keep the tables closed.** Users can't read `notification_outbox` or `push_tokens`. They can read and change only their own `push_settings`.
- **Limit tokens.** `register_push_token` accepts only Expo's token format and keeps the newest 10 per person. One account can't make us send thousands of pushes.
- **Send each row once, and don't lose any.** The route claims a row before sending, so a repeated call does nothing. A `pg_cron` job, which the project already uses, retries rows under an hour old that were never sent. Older ones are dropped.

- Ask for permission after the first ranked plate, not on launch. Everything works if the answer is no.
- Just before sending, check again that the post or comment still exists and that neither person has blocked the other.
- **Skip automatic follows.** Picking a username makes every new account follow the starter accounts, so each sign-up would otherwise buzz all of them. That trigger sets a flag for its transaction, and the push trigger checks it.
- One comment that replies to you and mentions you sends one push, as the Notifications page already counts it.
- "Your favorite is on the menu today" already exists on the web and is the best candidate for 1.1. It needs a morning job rather than a trigger.

### Links

Links to `/u/*`, `/post/*` and `/dining/*` open in the app when it's installed and on the website when it isn't. Invite links (`/auth/invite/*`) do too, as described under Invites. This needs an `apple-app-site-association` file served by the web app. The file is tied to the domain, so choose the permanent domain before launch.

- **List only those four paths.** `/auth/callback` and `/login` must stay in the browser, or signing in to the website on an iPhone would jump into the app and fail.
- **Links open without a login,** as they do on the website. Someone signed in only in Safari still sees the post.
- **Treat link contents as untrusted.** Check ids, usernames and invite codes with the shared helpers. Anything the app doesn't recognize opens in the browser.
- **Check on a real iPhone** that browsing the website in Safari stays in Safari with the app installed. It should, but Apple's page couldn't be read to confirm it.

### Accessibility and look

- Support larger text sizes, VoiceOver labels on the two comparison cards, and Reduce Motion.
- Follow the phone's light or dark setting, with an override in Settings. The website uses its own toggle.
- Keep the current logo, colors and Geist. The App Store icon must be 1,024 px with no transparency, so export a new one.

## App Store review requirements

Slopkins would be rejected today on login options, account deletion and the text filter. The work above closes all three. Two more items depend on people outside the team.

### Rules that apply

Rule numbers refer to Apple's [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

| Rule | What Apple wants | What we do |
| --- | --- | --- |
| 1.2 User content | Filter, report, block, and published contact details | Add the text filter; report and block exist; contact address in Settings |
| 2.1 Completeness | A working demo account | A seeded reviewer account with ranked plates, plus review notes |
| 4.2 Minimum functionality | More than a repackaged website | Native screens, camera, haptics, push |
| 4.5.4 Push | Optional, with a way to turn it off | Asked late, with a switch per type |
| 4.8 Login | An equivalent to Google sign-in | Sign in with Apple |
| 5.1.1(i) Privacy policy | Linked in the app and in the store listing | `/privacy`, with the additions below |
| 5.1.1(v) Accounts | Use without login where possible; deletion in the app | Menus open to everyone; Delete account in Settings |
| 5.2.1 Trademarks | No protected names or marks without permission | See the JHU name below |
| 5.2.2 Third-party services | Permission under the service's terms, with proof if Apple asks | See the menu data below |

### Confirm before submitting

- **Menu data.** Rule 5.2.2 applies to any app that shows content from another service, whatever the service. It does not ask for a letter up front, but a reviewer can ask for proof. Confirm the terms for each source (Nutrislice, the BLC cafe's Square store, the Student Center's Transact menus), starting with Hopkins Dining. **Recommendation:** get the answer in writing, because that is the easiest proof to send a reviewer.
- **The JHU name.** University guidance for [student groups](https://brand.jhu.edu/applying-the-brand/clubs-organizations) appears to allow brand colors but not university logos or the blue jay. The [use-of-name policy](https://brand.jhu.edu/resources/use-of-name) appears to require written approval. Ask the brand office about the name Slopkins, and about "JHU" in the listing. This summary comes from search results, so read both pages in full first.

### Who owns the Apple account

|  | Individual | Organization |
| --- | --- | --- |
| Seller name in the store | [That person's legal name](https://developer.apple.com/programs/enroll/) | The organization's name |
| Needs | Legal age, two-factor login | Legal entity, D-U-N-S number, its own website and email domain, someone with authority to sign |
| Cost | $99 a year | $99 a year, or [waived for nonprofits and accredited schools](https://developer.apple.com/support/fee-waiver/) |
| When that person graduates | The account goes with them | Stays with the organization |

A student club usually isn't a legal entity, and Apple doesn't accept trade names. **Recommendation:** ask JHU whether it can host the app or sponsor the club, with a fixed cutoff date. If there's no answer by then, enroll one person as an individual.

Moving the app to another account later is possible but awkward. Each Sign in with Apple user has to be [migrated to the new team](https://developer.apple.com/documentation/technotes/tn3159-migrating-sign-in-with-apple-users-for-an-app-transfer), and developers on Apple's forums cite a 60-day window. Settling ownership before launch avoids this.

### Store listing

- **Availability:** United States only at first.
- **Age rating:** answer yes to user content and social media. Apple's [definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions) put social media at 13+ by default, which matches the privacy policy.
- **State age laws:** Apple has published steps for [Texas](https://developer.apple.com/news/?id=2ezb6jhj), and for [Utah and Louisiana](https://developer.apple.com/news/?id=f5zj08ey), built on its Declared Age Range API. Apple has posted further Texas updates since, so check the current state just before submitting. Apple's age-rating page also mentions calling that API before turning on social features for people under 13. Confirm whether that applies to an app rated 13+.
- **Nutrition and allergens:** the menu shows tags such as "Contains Milk". Add a line saying the data comes from the dining halls and may be wrong, and to ask staff about allergies.
- **Review notes:** say who the app is for, how to reach a menu without logging in, and where report, block and delete are. Submit while the halls are serving, since an empty menu looks like a broken app.

### Privacy answers

Nothing is used for tracking, so no tracking prompt is needed.

| Data | Used for | Linked to the person |
| --- | --- | --- |
| Name, email, username | Account | Yes |
| Photos, captions, comments, rankings | The core feature; shown publicly | Yes |
| Grade, major, bio (optional) | Profile; shown publicly | Yes |
| User id, push token | Sign-in and notifications | Yes |
| Crash reports | Fixing bugs | No, with user ids left out |

Update `/privacy` before the beta to add Apple and Expo to the services listed, push tokens, grade, major and bio, the crash reporter if one is used, in-app deletion, and the 30-day photo purge.

## Build, release, testing and observability

Expo's cloud service (EAS) builds, signs and uploads the app, so nobody needs a Mac for a release. A Mac with Xcode is still useful for the iOS simulator; without one, developers test on their own iPhones.

### Builds

| Profile | For | Backend | Goes to |
| --- | --- | --- | --- |
| `development` | Daily work with live reload | Local Supabase or a test project | Team phones |
| `preview` | Checking a pull request | Test project | Team phones |
| `production` | Beta and store | Shared project | TestFlight, then the App Store |

- **A second Supabase project is needed.** Today there is one shared project, and test builds must not write to it.
- **Cost.** Search results for [Expo's pricing](https://expo.dev/pricing) show 15 iOS builds a month and updates for 1,000 monthly users on the free plan, then $19 a month plus usage. Confirm both before launch.
- **Secrets.** Only the Supabase URL and publishable key go in the app, under Expo's `EXPO_PUBLIC_` prefix. That prefix ships the value to every phone, exactly like `NEXT_PUBLIC_`.
- **Apple keys** (push, Sign in with Apple, upload) live in EAS and Vercel, never in the repo.

### Which Expo version

Start on whichever version npm marks `latest` the day the app is scaffolded. On December 23, 2026 that is SDK 58; 59.0.7 is tagged `next`, and Expo's [beta notes](https://expo.dev/changelog/sdk-59-beta) plan a stable release in early January.

Before submitting, confirm that EAS offers an Xcode 27 build image. Uploads need the iOS 27 SDK from April 2027.

### Releases

1. Merge to `main`. Migrations and API changes go out first, as today.
2. Build `production` and send it to TestFlight. Up to [100 team members and 10,000 outside testers](https://developer.apple.com/testflight/) can join. Outside testing needs a short Apple review first.
3. Run the release checklist on two real iPhones, one small and one large.
4. Submit to the App Store, with manual release turned on.
5. Use Apple's phased release for later updates, so a bad build can be paused.

**Over-the-air updates** ship JavaScript fixes without a review. Use them for bug fixes only: Apple's rule 2.5.2 bars downloading code that changes what the app does. Any native change needs a new store build.

**Who can publish.** An over-the-air update reaches every phone with no review. Limit publishing to two people with two-factor login, and never run it from a pull request.

**Forced updates.** On launch the app reads `/api/v1/config`. If its version is too old, it shows an "Update Slopkins" screen. This must be in 1.0, because it can't be added to phones that already have the app.

### Testing

| Layer | Tool | Covers |
| --- | --- | --- |
| Shared rules | `node --test` via `tsx`, like the existing test files | Insertion search, score bands, dates, name rules |
| Score match | Same, against local Supabase | `sentimentScore` equals the SQL `sentiment_score` |
| Database | pgTAP through `supabase test db` | Blocks, reports, text filter, deletion, one user reading another's data |
| API | Tests against local Supabase | Missing or expired token, retry with the same `clientId`, `409 list_changed`, a webhook call without the secret, a stale sign-in on the delete route |
| Website on phones | By hand in iPhone Safari and Android Chrome, before merging items 2, 3, 6, 8, 10, 15 and 16 | Sign in, log and rank, comment, delete a post, edit profile, sign out; one tab left open across the deploy |
| App flows | Maestro on a simulator | Sign in, browse, log and rank, report, block, delete account |

Check two things on a real phone early. Dates must resolve to Baltimore time in React Native's JavaScript engine, and photo uploads must work on campus Wi-Fi and cellular.

### Watching it in production

- Crash and error reporting in the app and the API, with user ids and post text left out.
- An alert when `POST /api/v1/meals` fails for more than 5% of requests in an hour. That is how a change in a menu source will first show.
- Counts from Postgres, with no analytics SDK: plates ranked per day, the share from the app (`meals.client_id` is set), and accounts created.
- Open reports older than 24 hours.

## Delivery plan

Aim to launch by mid-April 2027, while the halls are busy and classes are still on. The dates below work back from the end of classes. They are a proposal, since nobody has been assigned yet.

| Phase | Work items | Dates (2027) |
| --- | --- | --- |
| Permissions and accounts | — | Jan 4 – Jan 29 |
| Safety and API, web first | 1–8 | Jan 25 – Feb 12 |
| App shell and sign-in | 9, 10 | Jan 25 – Feb 12 |
| Menu, log and rank | 11, 12 | Feb 15 – Mar 5 |
| Social, profile, push and links | 13–17 | Mar 1 – Mar 19 |
| TestFlight beta | Fixes | Mar 8 – Apr 2 |
| **Go or no-go** | | **Apr 2** |
| Submit to Apple | | Apr 5 |
| **Launch** | | **Apr 12** |
| Last day of classes | | Apr 30 |

The last day of classes comes from third-party calendars, so check it with the registrar.

**Go or no-go on April 2.** Submit only if all of these are true:

- The terms for the menu data and the JHU name are confirmed.
- Twenty testers have each ranked three plates.
- No crash or lost-plate bug is open.
- Report, block and delete work on a real phone.

If not, keep the beta running and launch when fall classes start. A launch in the last week of April would reach students just as they leave.

### Work items

Sizes follow the UI/UX roadmap: S is under a day, M is 1–3 days, L is a week or more. Each row is one pull request.

| # | Work | Size | Needs |
| --- | --- | --- | --- |
| 1 | Fix removed photos showing on Explore, the comparison cards and `/rank` | S | — |
| 2 | Workspaces, `packages/core` with re-exports, tests and lint in CI | M | — |
| 3 | Text filter: migration, seed script, messages on the web, name fallback | M | — |
| 4 | `/terms` page and privacy policy update | S | — |
| 5 | `/api/v1` base, config, halls, menus, dish and favorites routes | M | 2 |
| 6 | `log_and_rank_meal`, limits on new meals, then the meals and saved-dishes routes | M | 5 |
| 7 | Reports and raw-meat routes | S | 5 |
| 8 | Account deletion: route, fresh sign-in, web button, photo purge job, `reporter_id` change | M | 5 |
| 9 | Expo app: tabs, theme, Supabase client, build profiles | M | 2 |
| 10 | Apple and Google sign-in, default username, invite codes, web Apple button, local sign-out on the web | L | 9, Apple account |
| 11 | Halls, menus, nutrition sheet, Want to Try and Favorites | L | 5, 9 |
| 12 | Plate, camera, rank flow, result | L | 6, 11 |
| 13 | Home, post, comments, replies, tags, likes, saves, report and block | L | 7, 10 |
| 14 | Profile, rankings, eatmap, follow lists, explore, settings | L | 8, 10 |
| 15 | Push: migration, webhook and its secret, sweep job, permission prompt, settings | L | 10, 13 |
| 16 | Universal links and permanent domain | M | 9 |
| 17 | Accessibility pass, app icon, store listing, demo account | M | 12–15 |

Items 1 to 4 improve the website even if the app never ships and depend on nothing, so start there. Item 8 does too, once item 5 is in. Together the items come to at least 8 to 11 weeks of full-time work. At ten hours a week each, the ten weeks of building from January 25 to April 2 need about four or five people. If time runs short, move push (15) to 1.1 first, then the eatmap.

### Definition of done for 1.0

- A new user can install, sign in and rank a first plate without help.
- The same plate shows the same score on the website.
- Every rule in the App Store table has been checked on a production build.
- `CLAUDE.md` and `README.md` cover the new layout, commands and the old-version rules.

## Risks and open questions

The largest risks are outside approvals and people, not code.

### Risks

| Risk | Likelihood | Effect | Response |
| --- | --- | --- | --- |
| Menu data terms aren't settled in time | Medium | Apple can hold or reject the app | Ask Hopkins Dining in January; don't submit without an answer |
| The university objects to the name | Medium | Rename after launch | Ask before the store listing is written; keep the name in one config file |
| Too few developers for the schedule | High | Launch slips past the end of classes | Decide on April 2; cut push first; fall launch as the fallback |
| The website changes faster than the app can follow | High | The app feels behind, or shared code breaks | Fix the 1.0 screen list; core tests in CI; web changes to shared code must typecheck the app |
| App Review rejects 1.0 | Medium | Days to weeks of delay | Submit a week before launch; reviewer account and clear notes |
| A menu source changes its format | Low | Menus and logging stop on both clients | Only the server parses it, so one web deploy fixes both |
| Reports go unanswered | Medium | Breaks rule 1.2 and harms users | Name two people for the inbox before the beta |
| A database change breaks old app versions | Medium | Installed apps fail | Expand, then contract; minimum version check |
| App work breaks the website on phones | Medium | Today's users can't log or delete posts | The rules in "Keeping the website working"; phone checks before merging |
| Someone forges calls to the push webhook | Medium | Spam notifications sent from our app | Shared secret, and send only what the outbox row says |
| Duplicate Apple and Google accounts | High | Users think their rankings are gone | Sign-in hint, account switch, login linking |
| Web and app need different React versions | Medium | Two copies in one install | Core never imports React; upgrade both together |

### Decisions needed

- [ ] Who owns the Apple developer account: JHU, a registered organization, or one person?
- [ ] Who contacts Hopkins Dining and the JHU brand office, and by when?
- [ ] Who builds the app, and for how many hours a week?
- [ ] What is the permanent domain? An organization account and app links both need a lasting one.
- [ ] Which two people answer reports?
- [ ] Should Want to Try lists stay public in the app, as they are on the web?
- [ ] Is a second Supabase project available for test builds?

## Sources

Apple rules and requirements were read on December 23, 2026, unless marked.

- Apple: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [April 2027 SDK requirement](https://developer.apple.com/app-store/submissions/), [enrollment](https://developer.apple.com/programs/enroll/), [fee waivers](https://developer.apple.com/support/fee-waiver/), [account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [TestFlight](https://developer.apple.com/testflight/), [age ratings](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions), [Texas](https://developer.apple.com/news/?id=2ezb6jhj), [Utah and Louisiana](https://developer.apple.com/news/?id=f5zj08ey)
- Package versions: the npm registry, for `expo` 58.1.5 and 59.0.7 and the React and React Native versions each one pins
- Slopkins code, migrations and docs at `ca94eb3`
- **Seen only as search summaries:** Expo's pricing and SDK 59 notes, Supabase's docs on [linking logins](https://supabase.com/docs/guides/auth/auth-identity-linking) and [deleting users](https://supabase.com/docs/guides/auth/auth-user-management), JHU's brand pages, and Apple's note on app transfers
- **From general knowledge, not checked:** Google blocking sign-in in web views, Keychain behavior, Apple sending a name only once, the expiry of Apple client secrets, App Store icon rules, links staying in Safari on the same site, and the sign-in time in a token surviving refreshes
