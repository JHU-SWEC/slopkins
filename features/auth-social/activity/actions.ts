"use server";

import { createClient } from "@/lib/supabase/server";
import { acknowledgeActivity } from "@slopkins/core/activity/social";
import { readActivityReceipt } from "./pages";
import type { ActivityWatermarks } from "@slopkins/core/activity/types";

/**
 * Remember when you last opened Activity, so the next visit (on any device)
 * can highlight what's new. No refresh(): this page keeps its "New"
 * highlights until you come back.
 */
export async function markActivitySeen(receipt: string): Promise<ActivityWatermarks | null> {
  try {
    return await acknowledgeActivity(await createClient(), readActivityReceipt(receipt));
  } catch (error) {
    console.warn("[activity] acknowledgment", error);
    return null;
  }
}
