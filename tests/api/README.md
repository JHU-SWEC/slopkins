# Tests that need Supabase

They run against a local Supabase, never the shared project, and create and delete their own accounts.

```bash
npx supabase@2 start        # needs Docker
npx supabase@2 test db      # the SQL tests in supabase/tests/
npm run dev                 # with .env.local pointing at the local Supabase
npm run test:api            # these files
```

The tests publish made-up menus, so `.env.local` also needs `MENU_SNAPSHOTS_ENABLED=1`. The push tests need any value in `PUSH_WEBHOOK_SECRET`; they never call Expo. To browse those menus without running the tests: `npx tsx --env-file=.env.local tests/api/seed.ts`.

`npx supabase@2 status` prints the local address and keys for `.env.local`.
