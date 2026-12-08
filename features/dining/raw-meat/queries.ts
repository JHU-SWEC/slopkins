import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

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
