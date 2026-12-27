// The database text filter's word list (public.blocked_terms, see the
// text_filter migrations), built from the same lists as name-rules.ts so this
// public repo never spells the words out. scripts/seed-blocked-terms.ts saves it.
import { ALSO_INSIDE_NORMAL_WORDS, ALWAYS_ALLOWED, listedTerms, RESERVED_ANYWHERE, RESERVED_EXACT } from "../profile/name-rules";

export type BlockedTerm = {
  term: string;
  /** What each one means is in the text_filter_matching migration. */
  match: "word" | "anywhere" | "name_exact" | "name_anywhere" | "allow";
};

// Dishes and food words that contain a blocked term, fine in posts and
// comments. Found by checking the list against dish names and a dictionary.
const FOOD_ALLOWED = [
  "fagioli", "fagiolo", "negroni", "arroz negro", "mole negro", "frijoles negros", "negra modelo", "negro modelo", "spotted dick",
];
// Ordinary words that contain a term blocked "anywhere".
const WORDS_ALLOWED = ["retardant"];

/** Letters only, words split by single spaces, as private.plain_words writes them. */
const plainWords = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, " ").trim();

export function blockedTerms(): BlockedTerm[] {
  return [
    // Terms found inside ordinary words, and very short ones, only as whole words.
    ...listedTerms().map((word): BlockedTerm => {
      const term = plainWords(word);
      return { term, match: ALSO_INSIDE_NORMAL_WORDS.has(word) || term.length < 3 ? "word" : "anywhere" };
    }),
    // "name_anywhere" already covers the whole name.
    ...[...RESERVED_EXACT].filter((term) => !RESERVED_ANYWHERE.includes(term)).map((term): BlockedTerm => ({ term, match: "name_exact" })),
    ...RESERVED_ANYWHERE.map((term): BlockedTerm => ({ term, match: "name_anywhere" })),
    ...[...ALWAYS_ALLOWED, ...FOOD_ALLOWED, ...WORDS_ALLOWED].map((term): BlockedTerm => ({ term, match: "allow" })),
  ].filter(({ term }) => term !== "");
}
