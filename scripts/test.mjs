// Runs every *.test.ts outside node_modules (npm test). Tests of the database
// and the API need a local Supabase, so they're separate (npm run test:api).
// test-hooks.mjs lets them import server code ("server-only").
import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";

const files = ["app", "features", "lib", "packages", "scripts", "apps"].flatMap((dir) =>
  globSync(`${dir}/**/*.test.ts`, { exclude: (path) => String(path).includes("node_modules") }));
const { status } = spawnSync(process.execPath, ["--import", "./scripts/test-hooks.mjs", "--import", "tsx", "--test", ...files], { stdio: "inherit" });
process.exit(status ?? 1);
