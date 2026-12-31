# The iPhone app

An Expo (React Native) app: a second client of the same Supabase project. It reads and writes Supabase directly wherever row-level security allows, and calls `/api/v1` on the website for the rest (menus, saving a meal, reports, deleting an account). The plan behind it is in [docs/ios-app-plan.md](../../docs/ios-app-plan.md).

```
app/          screens (Expo Router). Paths match the website's, so its links open here
components/   native UI
lib/          Supabase client, /api/v1 client, sign-in, query hooks, theme
app.config.ts the app's name, ids and permissions
eas.json      build profiles
```

Halls, hours, dates, ranking rules, name rules and most queries come from `packages/core`, shared with the website. Nothing else of the website's may be imported here (ESLint checks).

## Run it

1. `npm install` at the repo root.
2. Make `apps/mobile/.env.local`. All three values ship inside the app, so none may be a secret:

   ```bash
   EXPO_PUBLIC_SUPABASE_URL=<project URL>
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
   EXPO_PUBLIC_SITE_URL=<where the website runs, e.g. http://192.168.1.20:3000>
   ```

   On a real phone, "localhost" is the phone itself: use your computer's address on the Wi-Fi network. Use a test Supabase project, never the shared one. Each value is just an address, with no path, `?` or `#`; plain `http://` works only in development builds, so preview and production builds need `https://`.
3. Install a development build on your phone (below), then `npm start` in `apps/mobile`. Expo Go won't work: sign-in with Apple and push need our own build.

Without a Mac you can still check your work with `npm run typecheck`, `npm run lint`, `npm test` (all from the repo root) and `npm run bundle` here, which builds the app's JavaScript.

## Tests

`npm test` at the root runs the `*.test.ts` files here and in `packages/core`. The flows in `.maestro` drive the real app on an iOS simulator (a Mac, with [Maestro](https://maestro.mobile.dev)). Sign in by hand once first, since Apple's and Google's sign-in windows can't be scripted. `browse.yaml` starts signed out, so run it last:

```bash
maestro test -e APP_ID=com.slopkins.app.preview .maestro/rank.yaml
```

Before a release, go through the checklist in [docs/app-store-listing.md](../../docs/app-store-listing.md) on a real iPhone.

## Builds

| Profile | For | Backend |
| --- | --- | --- |
| `development` | Daily work with live reload | A test project |
| `preview` | Checking a pull request | The test project |
| `production` | TestFlight and the App Store | The shared project |

`npx eas-cli build --profile development --platform ios`. The three install side by side (`app.config.ts` gives each its own id and name). Set the three `EXPO_PUBLIC_` values, `EAS_PROJECT_ID` and `APP_VARIANT` for each environment in the EAS dashboard.

First-time setup, once someone has an Apple developer account: `npx eas-cli init`, copy the project id into `EAS_PROJECT_ID`, then settle `NAME` and `BUNDLE_ID` in `app.config.ts`. The bundle id can't change after the first upload.

## Sign-in setup

Once per Supabase project, in its dashboard under Authentication:

1. **URL Configuration → Redirect URLs:** add exactly `slopkins://auth/callback`. No wildcard: anything looser lets another app or page receive logins.
2. **Providers → Apple:** turn it on. Client IDs: the app's bundle id (and the `.preview` and `.dev` ones on a test project), then the website's Services ID. Secret key: made from the Apple `.p8` key, for the website only.
3. **Providers → Google** stays as it is. The app uses the same Google setup through the browser.
4. **Sign In / Up → Allow manual linking:** turn it on, so people can add a second login in Settings.

**Apple's secret key for the website expires within 6 months.** Put its renewal on the team calendar. The app's own sign-in doesn't use it.

On the website's server, set the `APPLE_` variables from the root README. They show the website's Apple button and let the server tell Apple when an account is deleted.

## Links into the app

`/u/*`, `/post/*`, `/dining/*` and `/auth/invite/*` links open in the app when it's installed. Three places have to agree:

- The website serves `/.well-known/apple-app-site-association` once `APPLE_TEAM_ID` and `APPLE_BUNDLE_ID` are set on its server. It must answer directly on the real domain: Apple doesn't follow redirects.
- The build claims the domain in `EXPO_PUBLIC_SITE_URL` (`associatedDomains` in `app.config.ts`), so **a new domain needs a new App Store build**.
- `packages/core/src/links.ts` decides which screen a link opens. `lib/incoming-link.ts` drops links from anywhere else and sends the ones without a screen to the browser.

Apple's servers fetch the file when the app is installed or updated and can take a day to notice a change. Never add `/login` or `/auth/callback` to it: signing in to the website on an iPhone would jump into the app and fail.

## Push setup

A follow, comment, tag, like or save adds a row to `notification_outbox` (migration `push_notifications`). The database calls the website, which sends it through Expo (`features/push`). Nothing is sent until all of this is done, once per Supabase project:

1. `npx eas-cli credentials` → iOS → Push Notifications: let EAS make the Apple push key. Builds need `EAS_PROJECT_ID`.
2. Make a long random secret (`openssl rand -hex 32`) and set it as `PUSH_WEBHOOK_SECRET` on the website's server.
3. In the Supabase SQL editor, with the same secret:

   ```sql
   select vault.create_secret('https://<the website>/api/internal/push', 'push_webhook_url');
   select vault.create_secret('<the secret>', 'push_webhook_secret');
   ```

To change either one later: `select vault.update_secret((select id from vault.secrets where name = 'push_webhook_url'), '<new value>');`. To stop all pushes at once, delete both.

If pushes don't arrive, look at `net._http_response` (what the website answered) and `cron.job_run_details` (the job that retries every five minutes).

## Rules

- **Old versions stay on phones for months.** Database functions and `/api/v1` may only gain optional things (docs/ios-app-plan.md, "Living with old app versions"). To retire old versions, raise `minimumVersion` in `app/api/v1/config/route.ts`: they then show an "Update Slopkins" screen.
- **Skip what you don't know.** New notification kinds, meals and halls reach old apps.
- **Over-the-air updates are for bug fixes only.** Apple doesn't allow using them to change what the app does. Two people can publish them, and never from a pull request.
- Bump `version` in `app.config.ts` for each App Store release.
