/** Old cookie for when you last opened Activity, before activity_seen. Read only as a fallback. */
export const ACTIVITY_SEEN_COOKIE = "activity_seen_at";

/** "now", "5m", "3h", "2d", "1w", then a date like "Oct 3". */
export function timeAgo(iso: string, now: number): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)}d`;
  if (seconds < 28 * 86400) return `${Math.floor(seconds / (7 * 86400))}w`;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  }).format(new Date(iso));
}
/** Normalize timestamps for exact lexical comparisons, preserving Postgres microseconds. */
export function activityTimestamp(value: string) {
  const match = value.match(/^(.*?)(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::\d{2})?)$/);
  if (!match) throw new Error("Invalid activity timestamp");
  const [, time, fraction = "", zone] = match;
  const instant = new Date(time + (zone.length === 3 ? `${zone}:00` : zone));
  return instant.toISOString().replace(".000Z", `.${fraction.padEnd(6, "0")}Z`);
}
