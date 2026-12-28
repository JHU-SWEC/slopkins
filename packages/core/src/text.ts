// Text people type, on its way to Postgres. Both apps and the server use these.

// A NUL, or half of a UTF-16 surrogate pair (half an emoji). JSON can carry
// both, but Postgres refuses them, so the whole write fails.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** Whether Postgres can store this text. Check before sending, and answer 400, not a failed write. */
export function isStorableText(text: string): boolean {
  return !UNSTORABLE.test(text);
}

/**
 * At most `max` characters, counted as Postgres's char_length does (code
 * points), and never cutting an emoji in half the way `.slice()` can.
 */
export function firstChars(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join("");
}
