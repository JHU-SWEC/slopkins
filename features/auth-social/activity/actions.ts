"use server";

import { createClient } from "@/lib/supabase/server";
import { markActivitySeenNow } from "./queries";

/**
 * Remember when you last opened Activity, so the next visit (on any device)
 * can highlight what's new. No refresh(): this page keeps its "New"
 * highlights until you come back.
 */
export async function markActivitySeen() {
  await markActivitySeenNow(await createClient(), null);
}
