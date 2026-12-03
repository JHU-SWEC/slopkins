// Menu days as YYYY-MM-DD strings in Baltimore time, whatever the server's
// or browser's timezone.

/** How many days back and ahead of today you can look at menus. */
export const MENU_DAYS_BACK = 7;
export const MENU_DAYS_AHEAD = 7;

/** Today's date as YYYY-MM-DD in Baltimore. */
export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}

/** When a YYYY-MM-DD day starts in Baltimore, as an ISO timestamp. */
export function startOfDay(date: string) {
  // Baltimore's UTC offset that night ("GMT-05:00" or "GMT-04:00"). 05:00 UTC
  // is around midnight there, before any 2 a.m. daylight-saving switch.
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T05:00:00Z`))
    .find((part) => part.type === "timeZoneName")?.value;
  const [, sign, hours, minutes] = name?.match(/([+-])(\d{2}):(\d{2})/) ?? [, "-", "05", "00"];
  const offsetMs = (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
  return new Date(new Date(`${date}T00:00:00Z`).getTime() - offsetMs).toISOString();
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

/** The days you can browse menus for: the past week, today and the coming week, in order. */
export function menuDays(today = todayISO()) {
  return Array.from({ length: MENU_DAYS_BACK + 1 + MENU_DAYS_AHEAD }, (_, i) => addDays(today, i - MENU_DAYS_BACK));
}

/** The details route also allows the day that just fell out of the browse window. */
export function menuDetailDays(today = todayISO()) {
  const days = menuDays(today);
  return [addDays(days[0], -1), ...days];
}

/** Include tomorrow's newest date before the Eastern midnight rollover. */
export function menuSnapshotDays(today = todayISO()) {
  return [...new Set([...menuDetailDays(today), ...menuDetailDays(addDays(today, 1))])];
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

/**
 * The meal being served right now in Baltimore: breakfast until 10:30am,
 * lunch until 4pm, dinner after that.
 */
export function currentMeal(now = new Date()): "breakfast" | "lunch" | "dinner" {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(now)
    .split(":")
    .map(Number);
  const minutes = hour * 60 + minute;
  if (minutes < 10 * 60 + 30) return "breakfast";
  if (minutes < 16 * 60) return "lunch";
  return "dinner";
}
