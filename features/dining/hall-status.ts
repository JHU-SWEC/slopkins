import "server-only";
import { connection } from "next/server";
import { todayISO } from "@slopkins/core/dates";
import type { Hall } from "@slopkins/core/halls";
import { formatTime, hasStallHours, mealTiming, openTiming, servingNowIndex } from "@slopkins/core/hours";
import { getMenus } from "@/lib/menus";

/** A hall's status when it serves nothing more today. */
export const CLOSED = "Closed";

/**
 * Whether a hall is serving now, and one line saying so: "Serving dinner",
 * "Dinner at 5 pm", "Opens at 11 am", "Closed", "4 kitchens", "2 stalls open", … From today's
 * menu (cached) and the hall's hours. Calls connection(): render in Suspense.
 */
export async function hallStatus(hall: Hall): Promise<{ open: boolean; status: string }> {
  // "Now" depends on the clock, so render per request; the menu is cached.
  await connection();
  const tabs = await getMenus(hall, todayISO()).catch(() => null);
  if (!tabs) return { open: false, status: "No menu right now" };
  // Nutrislice posts no menu on days a hall is closed.
  if (tabs.every((t) => t.dishes.length === 0)) return { open: false, status: CLOSED };
  if (tabs.every((t) => t.meal === null)) {
    // No meals (Levering's kitchens, the BLC cafe): open or not, then what's there.
    const withFood = tabs.filter((t) => t.dishes.length > 0);
    const open = openTiming(hall.slug);
    if (open.state === "later") return { open: false, status: `Opens at ${formatTime(open.start)}` };
    if (open.state === "ended" || open.state === "none") return { open: false, status: CLOSED };
    if (hall.source === "square") return { open: true, status: "Café" };
    if (hasStallHours(hall.slug)) {
      const open = withFood.filter((t) => openTiming(hall.slug, t.menuTypeSlug).state === "now").length;
      return { open: true, status: `${open} stall${open === 1 ? "" : "s"} open` };
    }
    return { open: true, status: `${withFood.length} kitchen${withFood.length === 1 ? "" : "s"}` };
  }
  const index = servingNowIndex(hall.slug, tabs);
  if (index < 0) return { open: false, status: CLOSED };
  const label = tabs[index].label;
  // servingNowIndex only picks a meal that's on now or later today.
  const timing = mealTiming(hall.slug, tabs[index].meal!);
  if (timing.state === "now") return { open: true, status: `Serving ${label.toLowerCase()}` };
  return { open: false, status: timing.state === "later" ? `${label} at ${formatTime(timing.start)}` : `${label} later today` };
}
