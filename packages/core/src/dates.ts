// Menu days as YYYY-MM-DD strings in Baltimore time, whatever the server's
// or browser's timezone.

/** How many whole Sunday-to-Saturday weeks you can browse: last week, this week and next week. */
export const MENU_WEEKS = 3;

// Reads the pieces of a date rather than a formatted string, because phones
// and browsers don't all format dates the same way.
function baltimoreParts(at: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/** Today's date as YYYY-MM-DD in Baltimore. */
export function todayISO(now = new Date()) {
  const { year, month, day } = baltimoreParts(now);
  return `${year}-${month}-${day}`;
}

/** When a YYYY-MM-DD day starts in Baltimore, as an ISO timestamp. */
export function startOfDay(date: string) {
  // At 05:00 UTC it's midnight in Baltimore in winter and 1 am in summer,
  // before any 2 a.m. daylight-saving switch.
  const probe = new Date(`${date}T05:00:00Z`);
  const summer = Number(baltimoreParts(probe).hour) === 1;
  return new Date(probe.getTime() - (summer ? 60 * 60_000 : 0)).toISOString();
}

/** The date `days` after a YYYY-MM-DD date. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Sunday that starts a YYYY-MM-DD date's week (Nutrislice weeks run Sunday to Saturday). */
export function weekStart(date: string) {
  return addDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay());
}

/**
 * The days you can browse menus for, in order: every day of last week, this
 * week and next week (Sunday to Saturday). Nutrislice serves whole weeks, so
 * next Saturday costs no more to show than tomorrow; days it hasn't published
 * yet just show an empty menu.
 */
export function menuDays(today = todayISO()) {
  const first = addDays(weekStart(today), -7);
  return Array.from({ length: MENU_WEEKS * 7 }, (_, i) => addDays(first, i));
}

/**
 * The details route also allows the days that just fell out of the browse
 * window: a menu opened before midnight (before Sunday's, a whole week) can
 * still load its details.
 */
export function menuDetailDays(today = todayISO()) {
  return [...new Set([...menuDays(addDays(today, -1)), ...menuDays(today)])];
}

/** Include tomorrow's newest date before the Eastern midnight rollover. */
export function menuSnapshotDays(today = todayISO()) {
  return [...new Set([...menuDetailDays(today), ...menuDetailDays(addDays(today, 1))])];
}

/**
 * Whether a meal eaten on a YYYY-MM-DD date can be logged: any day up to today
 * that the menu can be browsed for (from last week's Sunday), so a late dinner
 * or a forgotten meal can still go in. Mirrored by public.log_meal; change both together.
 */
export function canLogOn(date: string, today = todayISO()) {
  return date <= today && menuDays(today).includes(date);
}

/** The requested date if it's one of the browsable days, otherwise today. */
export function pickMenuDate(requested: unknown, today = todayISO()) {
  return typeof requested === "string" && menuDays(today).includes(requested) ? requested : today;
}

/** e.g. "Thu, Nov 13". */
export function formatDay(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...options,
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "12:40 PM", Baltimore time. */
export function clockTime(iso: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso));
}
