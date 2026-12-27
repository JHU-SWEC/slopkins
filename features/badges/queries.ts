import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlateCount } from "@/features/auth-social/profile/queries";
import { computeBadges, featuredBadges, type BadgeMeal } from "./badges";

/** Every badge, earned or not, for one profile, plus the ones shown on it. */
export async function getBadges(supabase: SupabaseClient, userId: string) {
  // RLS already hides deleted meals.
  // shortcut: reads at most PostgREST's row cap (1000 meals), move to an RPC if anyone logs more.
  const [plates, meals, picked] = await Promise.all([
    getPlateCount(supabase, userId),
    supabase
      .from("meals")
      .select("meal_dishes(dishes(name))")
      .eq("user_id", userId)
      .not("dining_hall_id", "is", null) // text posts (no hall) aren't meals
      .order("eaten_on")
      .order("created_at")
      .returns<{ meal_dishes: { dishes: { name: string } | null }[] }[]>(),
    supabase.from("profiles").select("featured_badges").eq("id", userId).maybeSingle<{ featured_badges: string[] | null }>(),
  ]);
  if (meals.error) throw meals.error;
  // 42703 = column missing: the featured-badges migration isn't on this database yet.
  if (picked.error && picked.error.code !== "42703") throw picked.error;
  const badges = computeBadges(
    plates,
    (meals.data ?? []).map((m): BadgeMeal => ({
      dishNames: m.meal_dishes.flatMap((md) => (md.dishes ? [md.dishes.name] : [])),
    })),
  );
  return { badges, featured: featuredBadges(badges, picked.data?.featured_badges ?? null) };
}
