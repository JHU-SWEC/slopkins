import "server-only";
import { fail, type Failure } from "@/lib/api";
import { menuDetailDays } from "@/lib/dates";
import { getHall } from "@/lib/halls";
import { getDishDetails, type DishDetails } from "@/lib/menus";

/**
 * One dish's label details (ingredients), which the menu leaves out to keep
 * each day small. Read from the same cached week as the menu. Used by
 * /dining/[slug]/details and /api/v1.
 */
export async function readDishDetails(slug: string, date: string | null, food: string | null): Promise<DishDetails | Failure> {
  const hall = getHall(slug);
  const foodId = food ? Number(food) : NaN;
  // Only days a menu page can show (plus yesterday's range, for a page left
  // open past Saturday midnight), so nobody can make the server fetch
  // arbitrary weeks.
  if (!hall || !date || !menuDetailDays().includes(date) || !Number.isSafeInteger(foodId)) {
    return fail("bad_request", "Bad request");
  }
  let details;
  try {
    details = await getDishDetails(hall, date, foodId);
  } catch {
    return fail("menu_unavailable", "Couldn't reach the menu");
  }
  return details ?? fail("not_on_menu", "Not on that day's menu");
}
