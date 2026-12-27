// Fills blocked_terms, the words the database refuses in captions, comments,
// ranking notes and profiles (the text_filter migration). The words come from
// the obscenity package, so this public repo never lists them. Safe to run
// again: terms that left the list are removed.
//
//   npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts
import { RESERVED_EXACT } from "@slopkins/core/profile/name-rules";
import { englishDataset } from "obscenity";
import { snapshotClient } from "./plate-scan/snapshot-client";

/** The same as private.plain_words. */
const plainWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

async function main() {
  const words = new Set<string>();
  englishDataset.removePhrasesIf((phrase) => {
    const word = plainWords(phrase.metadata?.originalWord ?? "");
    if (word) words.add(word);
    return false; // only reading the list, not changing it
  });

  const rows = [
    ...[...words].map((term) => ({ term, names_only: false })),
    ...[...RESERVED_EXACT].filter((term) => !words.has(term)).map((term) => ({ term, names_only: true })),
  ];
  if (words.size < 50) throw new Error(`Only ${words.size} words found; has the obscenity package changed?`);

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
  console.log(`${words.size} blocked words and ${rows.length - words.size} reserved names; ${gone.length} removed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
