import "server-only";
import { fail, type Failure } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { getHall } from "@/lib/halls";
import { getMenus } from "@/lib/menus";
import { createAdminClient } from "@/lib/supabase/admin";

export type RawMeatInput = {
  hallSlug: string;
  /** The menu tab the dish is on, e.g. "hopkins-cafe-lunch". */
  menuTypeSlug: string;
  /** Nutrislice food id (negative at the BLC cafe and the student center). */
  foodId: number;
};

export function isFoodId(value: unknown): value is number {
  return Number.isSafeInteger(value) && value !== 0;
}

/**
 * Reports a dish on today's menu as raw or undercooked. The website's Server
 * Action and /api/v1/raw-meat-reports both call this. Returns null when it worked.
 */
export async function reportRawMeat(userId: string, input: RawMeatInput): Promise<Failure | null> {
  const hall = getHall(input.hallSlug);
  if (!hall || !hall.menus.some((m) => m.menuTypeSlug === input.menuTypeSlug) || !isFoodId(input.foodId)) {
    return fail("not_found", "That dish couldn't be found.");
  }

  // Only today's menu: an alert is only useful while the food is being served.
  // The dish (and its name) comes from the real menu, never from the browser or the app,
  // so nobody can put made-up text in a public alert.
  const today = todayISO();
  let dish;
  try {
    const tabs = await getMenus(hall, today);
    dish = tabs.find((t) => t.menuTypeSlug === input.menuTypeSlug)?.dishes.find((d) => d.id === input.foodId);
  } catch {
    return fail("menu_unavailable", "Couldn't reach the dining hall menu. Try again in a bit.");
  }
  if (!dish) return fail("not_on_menu", "That dish isn't on today's menu.");

  // Users can't insert reports themselves (see the migration), so the server
  // writes it after the checks above, always as the signed-in user.
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[raw-meat] SUPABASE_SECRET_KEY is missing, so reports can't be saved.");
    return fail("not_set_up", "Reporting isn't set up on this server yet.");
  }

  const { data: hallRow } = await admin.from("dining_halls").select("id").eq("slug", hall.slug).maybeSingle();
  if (!hallRow) return fail("not_set_up", "This dining hall isn't set up in the database yet.");

  const { error } = await admin.from("raw_meat_reports").insert({
    user_id: userId,
    dining_hall_id: hallRow.id,
    menu_type_slug: input.menuTypeSlug,
    food_id: dish.id,
    dish_name: dish.name,
    served_on: today,
  });
  // 23505 = you already reported this dish today, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[raw-meat] saving report failed", error);
    return fail("failed", "Couldn't send your report. Please try again.");
  }

  return null;
}
