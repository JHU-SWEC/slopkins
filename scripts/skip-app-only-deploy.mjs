// Vercel's "ignore build step": exit 0 skips the deploy, exit 1 builds. Skips
// when everything changed since the last deploy is in the iPhone app. When it
// can't tell (first deploy, or that commit isn't in Vercel's shallow clone), it builds.
import { execFileSync } from "node:child_process";

const last = process.env.VERCEL_GIT_PREVIOUS_SHA;
let appOnly = false;
if (last) {
  try {
    const changed = execFileSync("git", ["diff", "--name-only", last, "HEAD"], { encoding: "utf8" }).split("\n").filter(Boolean);
    appOnly = changed.length > 0 && changed.every((file) => file.startsWith("apps/mobile/"));
  } catch {
    // Not in the clone: build.
  }
}
console.log(appOnly ? "Only the iPhone app changed: skipping this deploy." : "Building.");
process.exit(appOnly ? 0 : 1);
