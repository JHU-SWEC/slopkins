// Fills the database text filter's word list (private.blocked_terms, from
// supabase/migrations/20261227120000_text_filter.sql) from the same `obscenity`
// list and reserved names that name-rules.ts uses, so the words never appear
// in this repo. Replaces the whole list, so it's safe to run again.
//
//   npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts            # shows counts only
//   npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts --write    # replaces the list
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY. Run it after the
// migration reaches a database; until then the filter lets everything through.
import { textFilterTerms } from "@/features/auth-social/profile/name-rules";
import { snapshotClient } from "./plate-scan/snapshot-client";

async function main() {
  const terms = textFilterTerms();
  const counts = Object.groupBy(terms, (t) => t.match);
  console.log(Object.entries(counts).map(([match, list]) => `${match}: ${list?.length}`).join(", "));
  if (!process.argv.includes("--write")) {
    console.log("Dry run. Add --write to replace the list in the database.");
    return;
  }
  const { data, error } = await snapshotClient().rpc("replace_blocked_terms", { p_terms: terms });
  if (error) throw new Error(`replace_blocked_terms failed: ${error.message}`);
  console.log(`Saved ${data} terms.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
