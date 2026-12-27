# @slopkins/core

Plain TypeScript used by both the website (repo root) and the planned iOS app
(`apps/mobile`, see [docs/ios-app-plan.md](../../docs/ios-app-plan.md)).

- Import each file by its own path, e.g. `@slopkins/core/dates`. There's no
  index file, so a page never pulls in more than it uses (`name-rules` brings
  the `obscenity` word list).
- The old web paths (`lib/dates.ts`, `features/ranking/score.ts`, …) are
  one-line re-exports, so web code can keep importing them.
- Core never imports React, Next, Expo, `@/…` paths or `process.env`. ESLint
  enforces it.
- `src/ranking/score.ts` still mirrors the SQL function `public.sentiment_score`.
- `src/database.types.ts` is generated:
  `supabase gen types typescript --local > packages/core/src/database.types.ts`.
