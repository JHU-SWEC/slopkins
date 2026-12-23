"use server";

// Raw meat reports: a student says a dish they were served today was raw or
// undercooked. Everyone sees the alert (hall, dish, how many reports), never
// who reported. Reads are in queries.ts; the table is in
// supabase/migrations/20261208120000_raw_meat_reports.sql.
import { refresh } from "next/cache";
import { todayISO } from "@/lib/dates";
import { getHall } from "@/lib/halls";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { isFoodId, reportRawMeat, type RawMeatInput } from "./report";

export type RawMeatResult = { error?: string };

/** Report a dish on today's menu as raw or undercooked. */
export async function reportRawMeatAction(input: RawMeatInput): Promise<RawMeatResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to report raw meat." };
  const failure = await reportRawMeat(user.id, input);
  if (failure) return { error: failure.error };
  refresh();
  return {};
}

/** Take back your own report on a dish today. */
export async function undoRawMeatReportAction(input: RawMeatInput): Promise<RawMeatResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  if (!getHall(input.hallSlug) || !isFoodId(input.foodId)) return { error: "That dish couldn't be found." };

  // The database only lets you delete your own reports.
  const { data: hallRow } = await supabase.from("dining_halls").select("id").eq("slug", input.hallSlug).maybeSingle();
  if (!hallRow) return { error: "That dish couldn't be found." };
  const { error } = await supabase
    .from("raw_meat_reports")
    .delete()
    .eq("user_id", user.id)
    .eq("dining_hall_id", hallRow.id)
    .eq("food_id", input.foodId)
    .eq("served_on", todayISO());
  if (error) {
    console.error("[raw-meat] undo failed", error);
    return { error: "Couldn't take that back. Please try again." };
  }

  refresh();
  return {};
}
