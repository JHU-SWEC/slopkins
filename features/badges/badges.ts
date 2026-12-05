// Badges are worked out from what someone has already logged, so nothing is
// stored: earning one is just reaching its goal.

export type Badge = {
  id: string;
  icon: string;
  name: string;
  description: string;
  /** How far along they are, out of `goal`. */
  progress: number;
  goal: number;
  earned: boolean;
};

/** One logged meal, oldest first, with the names of the dishes on the plate. */
export type BadgeMeal = { dishNames: string[] };

const MILESTONES: [number, string, string][] = [
  [1, "🍽️", "First Plate"],
  [10, "🥄", "Regular"],
  [25, "🍴", "Seasoned"],
  [50, "🏅", "Half Century"],
  [100, "💯", "Centurion"],
  [250, "🏆", "Dining Hall Legend"],
  [500, "👑", "Slopkins Royalty"],
];

const DESSERT = /cookie|brownie|\bcake\b|cheesecake|ice cream|gelato|sundae|cupcake|pudding|\bpie\b|donut|doughnut|cobbler/i;

// Dessert Connoisseur: desserts on ranked plates (each dessert dish counts).
const DESSERT_TIERS: [number, string][] = [
  [1, "I"],
  [10, "II"],
  [25, "III"],
  [50, "IV"],
];

// Each food: a streak badge (on the plate several meals in a row) and an
// obsession badge (on at least half of all their meals, and at least a few times).
const FOODS: { food: string; icon: string; match: RegExp; streak: string; obsession: string }[] = [
  { food: "chicken", icon: "🐔", match: /chicken|wings?\b|tenders?\b|nuggets?\b/i, streak: "Chicken Run", obsession: "Poultry Devotee" },
  { food: "pizza", icon: "🍕", match: /pizza|flatbread/i, streak: "Pizza Party", obsession: "Slice of Life" },
  { food: "burgers", icon: "🍔", match: /burger/i, streak: "Burger Binge", obsession: "Patty Person" },
  { food: "pasta", icon: "🍝", match: /pasta|penne|spaghetti|\bmac\b|macaroni|ziti|rigatoni|fettuccine|lasagna|tortellini/i, streak: "Pasta La Vista", obsession: "Carb Loader" },
  { food: "fries", icon: "🍟", match: /\bfries\b|\btots\b/i, streak: "Fry Day Every Day", obsession: "Spud Stud" },
  { food: "salad", icon: "🥗", match: /salad/i, streak: "Rabbit Mode", obsession: "Leaf Lover" },
  { food: "rice", icon: "🍚", match: /\brice\b/i, streak: "Rice Is Nice", obsession: "Grain Brain" },
  { food: "tacos", icon: "🌮", match: /taco|burrito|quesadilla|nacho/i, streak: "Taco Tuesday (Every Day)", obsession: "Tex-Mex Mode" },
  { food: "eggs", icon: "🍳", match: /\beggs?\b|omelet/i, streak: "Egg-cellent", obsession: "Yolk Folk" },
  { food: "waffles and pancakes", icon: "🧇", match: /waffle|pancake|french toast/i, streak: "Brunch Forever", obsession: "Syrup Sipper" },
  { food: "dessert", icon: "🍪", match: DESSERT, streak: "Sweet Tooth", obsession: "Dessert First" },
];

const STREAK = 5;
const OBSESSION_MIN = 5;
export const MAX_FEATURED = 10;

export function computeBadges(plates: number, meals: BadgeMeal[]): Badge[] {
  const badges: Badge[] = MILESTONES.map(([goal, icon, name]) => ({
    id: `plates-${goal}`,
    icon,
    name,
    description: goal === 1 ? "Rank your first plate" : `Rank ${goal} plates`,
    progress: Math.min(plates, goal),
    goal,
    earned: plates >= goal,
  }));

  for (const { food, icon, match, streak, obsession } of FOODS) {
    let run = 0;
    let best = 0;
    let total = 0;
    for (const meal of meals) {
      const had = meal.dishNames.some((name) => match.test(name));
      run = had ? run + 1 : 0;
      best = Math.max(best, run);
      if (had) total++;
    }
    badges.push({
      id: `streak-${food}`,
      icon,
      name: streak,
      description: `Have ${food} ${STREAK} meals in a row`,
      progress: Math.min(best, STREAK),
      goal: STREAK,
      earned: best >= STREAK,
    });
    // Half their meals, but never fewer than OBSESSION_MIN, so a full bar always means earned.
    const needed = Math.max(OBSESSION_MIN, Math.ceil(meals.length / 2));
    badges.push({
      id: `obsession-${food}`,
      icon,
      name: obsession,
      description: `Have ${food} in at least half your meals (${OBSESSION_MIN}+ times)`,
      progress: Math.min(total, needed),
      goal: needed,
      earned: total >= needed,
    });
  }
  const desserts = meals.reduce((n, m) => n + m.dishNames.filter((name) => DESSERT.test(name)).length, 0);
  for (const [goal, level] of DESSERT_TIERS) {
    badges.push({
      id: `desserts-${goal}`,
      icon: "🍰",
      name: `Dessert Connoisseur ${level}`,
      description: goal === 1 ? "Rank a plate with dessert" : `Rank ${goal} desserts`,
      progress: Math.min(desserts, goal),
      goal,
      earned: desserts >= goal,
    });
  }
  return badges;
}

/**
 * The badges shown as tags on a profile: the ones they picked (still earned,
 * in their order), or until they pick, their first MAX_FEATURED earned.
 */
export function featuredBadges(badges: Badge[], picked: string[] | null): Badge[] {
  const earned = badges.filter((b) => b.earned);
  if (!picked) return earned.slice(0, MAX_FEATURED);
  return picked.flatMap((id) => earned.find((b) => b.id === id) ?? []).slice(0, MAX_FEATURED);
}
