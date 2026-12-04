import { getHall, halls } from "@/lib/halls";

/** The hall you last opened on the Menus tab, by slug (see remember-hall.tsx). */
export const LAST_HALL_COOKIE = "last-hall";

/** Where /dining goes: your last hall, or the first one. */
export function logPath(cookie: string | undefined) {
  return `/dining/${(cookie && getHall(cookie)?.slug) || halls[0].slug}`;
}
