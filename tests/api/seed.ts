// Puts the made-up menus into the local Supabase, to browse on a local website.
// The tests do this themselves.
//   npx tsx --env-file=.env.local tests/api/seed.ts
import { seedMenus } from "./menus";

seedMenus().then(
  () => console.log("Menus are in."),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
