// The words on a post that both apps work out the same way.
import { addDays, formatDay, todayISO } from "../dates";

/**
 * A post's meal and day: "Dinner", or for one logged on a later day than it
 * was eaten, "Dinner yesterday", "Dinner on Tuesday" or "Lunch on Nov 22". ""
 * when there's nothing to say.
 */
export function mealWhen({ meal, eatenOn, at }: { meal: string | null; eatenOn?: string; at: string }, now: number): string {
  const name = meal ? meal[0].toUpperCase() + meal.slice(1) : "";
  if (!eatenOn || eatenOn >= todayISO(new Date(at))) return name;
  const today = todayISO(new Date(now));
  if (eatenOn === addDays(today, -1)) return name ? `${name} yesterday` : "Yesterday";
  const day = formatDay(eatenOn, eatenOn >= addDays(today, -6)
    ? { weekday: "long", month: undefined, day: undefined }
    : { weekday: undefined });
  return name ? `${name} on ${day}` : day;
}

/** What a post is called in a sentence: "lunch at FFC", "meal at Levering", or "post" for a text post, which has no hall. */
export function postName({ meal, hall }: { meal: string | null; hall: string | null }): string {
  return hall ? `${meal ?? "meal"} at ${hall}` : meal ?? "post";
}

/** Same rule as add_comment: "@name" at the start or after a non-name character. */
const MENTION = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,20})(?![A-Za-z0-9_])/g;

/** A comment cut into plain text and @mentions of real accounts, in order. */
export function splitMentions(body: string, mentions: string[]): { text: string; username?: string }[] {
  const known = new Set(mentions);
  const parts: { text: string; username?: string }[] = [];
  let from = 0;
  for (const match of body.matchAll(MENTION)) {
    const username = match[2].toLowerCase();
    if (!known.has(username)) continue;
    const at = match.index + match[1].length;
    if (at > from) parts.push({ text: body.slice(from, at) });
    parts.push({ text: `@${match[2]}`, username });
    from = at + 1 + match[2].length;
  }
  if (from < body.length || parts.length === 0) parts.push({ text: body.slice(from) });
  return parts;
}

/** The @name being typed at the end of `text`, without the @, or null. */
export function typedMention(text: string): string | null {
  return text.match(/(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{0,20})$/)?.[1] ?? null;
}
