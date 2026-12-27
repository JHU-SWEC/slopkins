import { connection, type NextRequest } from "next/server";
import type { ApiMenus } from "@slopkins/core/api/types";
import { apiError, fail, guarded, privateJson, publicJson } from "@/lib/api";
import { canLogOn, menuDays, todayISO } from "@slopkins/core/dates";
import { getHall } from "@slopkins/core/halls";
import { getMenus, listMenus, withoutMacros } from "@/lib/menus";
import { getTokenUser } from "@/lib/supabase/token";

// GET /api/v1/halls/<hall>/menus?date=YYYY-MM-DD (today without a date)
// Everyone gets the same public menu. Nutrition is for signed-in people, as on
// the website, so a request with a login gets its own answer, never a shared one.
export async function GET(request: NextRequest, { params }: RouteContext<"/api/v1/halls/[slug]/menus">) {
  await connection();
  return guarded(request, async () => {
    const hall = getHall((await params).slug);
    if (!hall) return apiError(fail("not_found", "That dining hall doesn't exist."));
    const today = todayISO();
    const date = request.nextUrl.searchParams.get("date") ?? today;
    // Only the days the website shows, so nobody can make the server fetch arbitrary weeks.
    if (!menuDays(today).includes(date)) return apiError(fail("bad_request", "Pick a day from last week through next week."));

    const [user, tabs] = await Promise.all([
      getTokenUser(request),
      getMenus(hall, date).catch((error: Error) => {
        console.warn("[api] menu unavailable", hall.slug, date, error.message);
        return null;
      }),
    ]);
    // A login that was sent but isn't valid: say so, or the app would show
    // missing nutrition instead of signing in again.
    if (!user && request.headers.has("authorization")) return apiError(fail("unauthorized", "Log in again."));
    if (!tabs) return apiError(fail("menu_unavailable", "Couldn't reach the dining hall menu. Try again in a bit."));

    const body = (list: ApiMenus["tabs"]): ApiMenus => ({
      hallSlug: hall.slug, date, today, canLog: canLogOn(date, today), tabs: list,
    });
    return user ? privateJson(body(listMenus(tabs))) : publicJson(body(withoutMacros(listMenus(tabs))));
  });
}
