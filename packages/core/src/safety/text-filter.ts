/** The error code the database raises for a blocked word (the text_filter migration). */
export const BLOCKED_TEXT = "SK001";

export function isBlockedText(error: { code?: string } | null | undefined) {
  return error?.code === BLOCKED_TEXT;
}

/** e.g. "Your caption includes a word that isn't allowed. Change it and try again." */
export function blockedTextMessage(what = "That") {
  return `${what} includes a word that isn't allowed. Change it and try again.`;
}
