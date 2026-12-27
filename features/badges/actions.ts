"use server";

import { refresh } from "next/cache";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { MAX_FEATURED } from "@slopkins/core/badges/badges";
import { getBadges } from "@slopkins/core/badges/queries";

/** Show (show = true) or hide one of your earned badges on your profile. */
export async function setBadgeFeatured(badgeId: string, show: boolean): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to pick your badges." };

  const { badges, featured } = await getBadges(supabase, user.id);
  if (!badges.some((b) => b.id === badgeId && b.earned)) return { error: "You haven't earned that badge yet." };

  // Start from what the profile shows now, so the first pick keeps the rest in place.
  const ids = featured.map((b) => b.id).filter((id) => id !== badgeId);
  if (show) {
    if (ids.length >= MAX_FEATURED) return { error: `You can show up to ${MAX_FEATURED} badges. Hide one first.` };
    ids.push(badgeId);
  }

  const { error } = await supabase.from("profiles").update({ featured_badges: ids }).eq("id", user.id);
  if (error) {
    // 42703 / PGRST204 = column missing: the featured-badges migration isn't on this database yet.
    const missing = error.code === "42703" || error.code === "PGRST204";
    return { error: missing ? "Picking badges isn't available yet." : "Couldn't save. Please try again." };
  }
  refresh();
  return {};
}
