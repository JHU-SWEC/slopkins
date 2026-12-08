"use server";

// Raw meat reports: a student says a dish they were served today was raw or
// undercooked. Everyone sees the alert (hall, dish, how many reports), never
// who reported. Reads are in queries.ts; the table is in
// supabase/migrations/20261208120000_raw_meat_reports.sql.
import { refresh } from "next/cache";
import { todayISO } from "@/lib/dates";
import { getHall } from "@/lib/halls";
import { getMenus } from "@/lib/menus";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export type RawMeatResult = { error?: string };

type ReportInput = {
  hallSlug: string;
  /** The menu tab the dish is on, e.g. "hopkins-cafe-lunch". */
  menuTypeSlug: string;
  /** Nutrislice food id (negative at the BLC cafe and the student center). */
  foodId: number;
};

function isFoodId(value: unknown): value is number {
  return Number.isSafeInteger(value) && value !== 0;
}

/** Report a dish on today's menu as raw or undercooked. */
export async function reportRawMeatAction(input: ReportInput): Promise<RawMeatResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to report raw meat." };

  const hall = getHall(input.hallSlug);
  if (!hall || !hall.menus.some((m) => m.menuTypeSlug === input.menuTypeSlug) || !isFoodId(input.foodId)) {
    return { error: "That dish couldn't be found." };
  }

  // Only today's menu: an alert is only useful while the food is being served.
  // The dish (and its name) comes from the real menu, never from the browser,
  // so nobody can put made-up text in a public alert.
  const today = todayISO();
  let dish;
  try {
    const tabs = await getMenus(hall, today);
    dish = tabs.find((t) => t.menuTypeSlug === input.menuTypeSlug)?.dishes.find((d) => d.id === input.foodId);
  } catch {
    return { error: "Couldn't reach the dining hall menu. Try again in a bit." };
  }
  if (!dish) return { error: "That dish isn't on today's menu." };

  // Users can't insert reports themselves (see the migration), so the server
  // writes it after the checks above, always as the signed-in user.
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[raw-meat] SUPABASE_SECRET_KEY is missing, so reports can't be saved.");
    return { error: "Reporting isn't set up on this server yet." };
  }

  const { data: hallRow } = await admin.from("dining_halls").select("id").eq("slug", hall.slug).maybeSingle();
  if (!hallRow) return { error: "This dining hall isn't set up in the database yet." };

  const { error } = await admin.from("raw_meat_reports").insert({
    user_id: user.id,
    dining_hall_id: hallRow.id,
    menu_type_slug: input.menuTypeSlug,
    food_id: dish.id,
    dish_name: dish.name,
    served_on: today,
  });
  // 23505 = you already reported this dish today, which is what we wanted.
  if (error && error.code !== "23505") {
    console.error("[raw-meat] saving report failed", error);
    return { error: "Couldn't send your report. Please try again." };
  }

  refresh();
  return {};
}

/** Take back your own report on a dish today. */
export async function undoRawMeatReportAction(input: ReportInput): Promise<RawMeatResult> {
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
