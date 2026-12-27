// Fills the account App Review signs in with, so it isn't empty: twelve ranked
// plates from real dishes over the past week. Sign in to the app with that
// account once, pick its username, then:
//
//   npx tsx --env-file=.env.local scripts/seed-review-account.ts <username> --dry-run
//
// Its posts are public like anyone's. Delete the account from Settings when
// the review is over; that removes everything here too.
import { addDays, todayISO } from "@slopkins/core/dates";
import { sentimentScore } from "@slopkins/core/ranking/score";
import type { Sentiment } from "@slopkins/core/ranking/types";
import { snapshotClient } from "./plate-scan/snapshot-client";

const MEALS = ["lunch", "dinner"] as const;
/** Best first. */
const VERDICTS: { sentiment: Sentiment; plates: number }[] = [
  { sentiment: "liked", plates: 6 }, { sentiment: "fine", plates: 4 }, { sentiment: "disliked", plates: 2 },
];
const PLATES = VERDICTS.reduce((sum, { plates }) => sum + plates, 0);

async function main() {
  const username = process.argv[2];
  if (!username || username.startsWith("--")) throw new Error("Usage: seed-review-account.ts <username> [--dry-run]");
  const supabase = snapshotClient();

  const { data: person, error } = await supabase.from("profiles").select("id, username").eq("username", username.toLowerCase()).maybeSingle();
  if (error) throw error;
  if (!person) throw new Error(`There's no @${username}. Sign in to the app with that account first.`);

  // Only ever an empty account, so a typo can't touch a real person's list.
  const { count, error: notCounted } = await supabase.from("meals").select("id", { count: "exact", head: true }).eq("user_id", person.id);
  if (notCounted) throw notCounted;
  if (count) throw new Error(`@${person.username} already has ${count} meals, so nothing was added.`);

  const [halls, places] = await Promise.all([
    supabase.from("dining_halls").select("id, slug"),
    supabase.from("dish_places").select("dish_id, hall_slug").not("hall_slug", "is", null).order("served_on", { ascending: false }).limit(PLATES * 4),
  ]);
  if (halls.error) throw halls.error;
  if (places.error) throw places.error;
  // Two dishes a plate, always from the same hall.
  const byHall = Map.groupBy(places.data, (place) => place.hall_slug!);
  const plates = [...byHall].flatMap(([slug, dishes]) => {
    const hall = halls.data.find((one) => one.slug === slug);
    const ids = [...new Set(dishes.map((dish) => dish.dish_id!))];
    return hall ? Array.from({ length: Math.ceil(ids.length / 2) }, (_, index) => ({ hall: hall.id, dishes: ids.slice(index * 2, index * 2 + 2) })) : [];
  });
  if (plates.length === 0) throw new Error("No dishes in this database yet. Log a meal first.");

  const spots = VERDICTS.flatMap(({ sentiment, plates: size }) =>
    Array.from({ length: size }, (_, index) => ({ sentiment, score: sentimentScore(sentiment, index, size) })));
  console.log(`${spots.length} plates for @${person.username} from ${plates.length} different ones.`);
  if (process.argv.includes("--dry-run")) return;

  for (const [index, { sentiment, score }] of spots.entries()) {
    const plate = plates[index % plates.length];
    const day = addDays(todayISO(), -1 - Math.floor(index / 2));
    // 5 pm and 11 pm UTC: about lunch and dinner time in Baltimore.
    const at = `${day}T${index % 2 ? "23" : "17"}:15:00Z`;
    const meal = await supabase.from("meals")
      .insert({ user_id: person.id, dining_hall_id: plate.hall, meal: MEALS[index % 2], eaten_on: day, created_at: at }).select("id").single();
    if (meal.error) throw meal.error;
    const saved = await Promise.all([
      supabase.from("meal_dishes").insert(plate.dishes.map((dish_id) => ({ meal_id: meal.data.id, dish_id, rank_status: "ranked" as const }))),
      supabase.from("plate_rankings").insert({ user_id: person.id, meal_id: meal.data.id, sentiment, score, created_at: at }),
    ]);
    for (const result of saved) if (result.error) throw result.error;
  }
  console.log("Done.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
