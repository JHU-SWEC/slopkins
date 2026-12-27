"use server";

// Raw meat reports: a student says a dish they were served today was raw or
// undercooked. Everyone sees the alert (hall, dish, how many reports), never
// who reported. Reads are in @slopkins/core/dining/raw-meat; the table is in
// supabase/migrations/20261208120000_raw_meat_reports.sql.
import { refresh } from "next/cache";
import { isFoodId } from "@slopkins/core/menu-types";
import { getHall } from "@slopkins/core/halls";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { undoRawMeatReport } from "@slopkins/core/dining/raw-meat";
import { reportRawMeat, type RawMeatInput } from "./report";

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

  const undone = await undoRawMeatReport(supabase, user.id, input.hallSlug, input.foodId);
  if (undone.error) return undone;
  refresh();
  return {};
}
