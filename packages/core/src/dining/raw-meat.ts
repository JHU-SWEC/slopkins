import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { todayISO } from "../dates";

/** One reported dish on a day: where, what, how many people, and when last. */
export type RawMeatAlert = {
  hallSlug: string;
  hallName: string;
  menuTypeSlug: string;
  foodId: number;
  dishName: string;
  reportCount: number;
  lastReportedAt: string;
};

type Client = SupabaseClient<Database>;

/** Every raw meat alert on a day (YYYY-MM-DD), newest first. Public: no reporter ids. */
export async function getRawMeatAlerts(supabase: SupabaseClient, date: string): Promise<RawMeatAlert[]> {
  const { data, error } = await (supabase as Client).rpc("get_raw_meat_alerts", { p_on: date });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    hallSlug: row.hall_slug,
    hallName: row.hall_name,
    menuTypeSlug: row.menu_type_slug,
    foodId: Number(row.food_id),
    dishName: row.dish_name,
    reportCount: row.report_count,
    lastReportedAt: row.last_reported_at,
  }));
}

/** How many people reported each dish, by food id: a dish can be on several of a hall's menus. */
export function countByDish(alerts: RawMeatAlert[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const alert of alerts) counts[alert.foodId] = (counts[alert.foodId] ?? 0) + alert.reportCount;
  return counts;
}

/** The food ids you reported at one hall on a day, so the sheet can say "You reported this". */
export async function getMyRawMeatReports(
  supabase: SupabaseClient,
  userId: string,
  hallSlug: string,
  date: string,
): Promise<number[]> {
  const { data, error } = await (supabase as Client)
    .from("raw_meat_reports")
    .select("food_id, dining_halls!inner(slug)")
    .eq("user_id", userId)
    .eq("served_on", date)
    .eq("dining_halls.slug", hallSlug);
  if (error) throw error;
  return (data ?? []).map((row) => Number(row.food_id));
}

/** Takes back your own report on a dish today. */
export async function undoRawMeatReport(
  supabase: SupabaseClient,
  userId: string,
  hallSlug: string,
  foodId: number,
): Promise<{ error?: string }> {
  // The database only lets you delete your own reports.
  const { data: hall } = await (supabase as Client).from("dining_halls").select("id").eq("slug", hallSlug).maybeSingle();
  if (!hall) return { error: "That dish couldn't be found." };
  const { error } = await (supabase as Client)
    .from("raw_meat_reports")
    .delete()
    .eq("user_id", userId)
    .eq("dining_hall_id", hall.id)
    .eq("food_id", foodId)
    .eq("served_on", todayISO());
  if (error) {
    console.error("[raw-meat] undo failed", error);
    return { error: "Couldn't take that back. Please try again." };
  }
  return {};
}
