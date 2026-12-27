// Fills blocked_terms, the words the database refuses in posts, comments,
// ranking notes and profiles (the text_filter migrations). The words come from
// the obscenity package, so this public repo never lists them. Safe to run
// again: terms that left the list are removed.
//
//   npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts
import { blockedTerms } from "@slopkins/core/safety/blocked-terms";
import { snapshotClient } from "./plate-scan/snapshot-client";

async function main() {
  const rows = blockedTerms();
  const blocked = rows.filter(({ match }) => match === "word" || match === "anywhere").length;
  if (blocked < 50) throw new Error(`Only ${blocked} words found; has the obscenity package changed?`);

  const supabase = snapshotClient();
  const { data: before, error: readError } = await supabase.from("blocked_terms").select("term");
  if (readError) throw readError;
  const { error } = await supabase.from("blocked_terms").upsert(rows);
  if (error) throw error;

  const keep = new Set(rows.map((row) => row.term));
  const gone = before.map((row) => row.term).filter((term) => !keep.has(term));
  if (gone.length) {
    const removed = await supabase.from("blocked_terms").delete().in("term", gone);
    if (removed.error) throw removed.error;
  }
  console.log(`${blocked} blocked words, ${rows.length - blocked} reserved names and allowed words; ${gone.length} removed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
