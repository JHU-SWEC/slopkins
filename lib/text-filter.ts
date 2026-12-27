// The database refuses blocked words in captions, titles, comments, ranking
// notes and profiles with SQLSTATE SK001 (supabase/migrations/*_text_filter.sql).
// Actions turn that into a message a person can act on.

export const BLOCKED_TEXT_MESSAGE = "That has a word that isn't allowed on Slopkins. Please change it.";

/** True if a Supabase error is the text filter refusing a word. */
export function isBlockedText(error: { code?: string } | null | undefined): boolean {
  return error?.code === "SK001";
}
