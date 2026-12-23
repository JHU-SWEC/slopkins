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

   On a real phone, "localhost" is the phone itself: use your computer's address on the Wi-Fi network. Use a test Supabase project, never the shared one.
3. Install a development build on your phone (below), then `npm start` in `apps/mobile`. Expo Go won't work: sign-in with Apple and push need our own build.

Without a Mac you can still check your work with `npm run typecheck`, `npm run lint`, `npm test` (all from the repo root) and `npm run bundle` here, which builds the app's JavaScript.

## Builds

| Profile | For | Backend |
| --- | --- | --- |
| `development` | Daily work with live reload | A test project |
| `preview` | Checking a pull request | The test project |
| `production` | TestFlight and the App Store | The shared project |

`npx eas-cli build --profile development --platform ios`. The three install side by side (`app.config.ts` gives each its own id and name). Set the three `EXPO_PUBLIC_` values, `EAS_PROJECT_ID` and `APP_VARIANT` for each environment in the EAS dashboard.

First-time setup, once someone has an Apple developer account: `npx eas-cli init`, copy the project id into `EAS_PROJECT_ID`, then settle `NAME` and `BUNDLE_ID` in `app.config.ts`. The bundle id can't change after the first upload.

## Rules

- **Old versions stay on phones for months.** Database functions and `/api/v1` may only gain optional things (docs/ios-app-plan.md, "Living with old app versions"). To retire old versions, raise `minimumVersion` in `app/api/v1/config/route.ts`: they then show an "Update Slopkins" screen.
- **Skip what you don't know.** New notification kinds, meals and halls reach old apps.
- **Over-the-air updates are for bug fixes only.** Apple doesn't allow using them to change what the app does. Two people can publish them, and never from a pull request.
- Bump `version` in `app.config.ts` for each App Store release.
