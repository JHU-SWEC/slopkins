/**
 * Optional "loot rarity" display for scores, toggled in the settings menu.
 * Each tier stands for a rating (2, 4, 6, 8, 10); a score shows as the name
 * of the nearest one, in the tier's color. Display only: stored scores stay 0–10.
 */
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

/**
 * Same shape as SENTIMENT_STYLES, as `rarity:` variants so they override the
 * verdict colors only while the setting is on. `score`: a filled badge.
 * `number`: just the number's color.
 */
export const RARITIES: Record<Rarity, { name: string; rating: number; score: string; number: string }> = {
  common: { name: "Common", rating: 2, score: "rarity:bg-gray-500", number: "rarity:text-gray-500" },
  uncommon: { name: "Uncommon", rating: 4, score: "rarity:bg-green-500", number: "rarity:text-green-600" },
  rare: { name: "Rare", rating: 6, score: "rarity:bg-sky-500", number: "rarity:text-sky-600" },
  epic: { name: "Epic", rating: 8, score: "rarity:bg-violet-500", number: "rarity:text-violet-600" },
  legendary: { name: "Legendary", rating: 10, score: "rarity:bg-amber-500", number: "rarity:text-amber-500" },
};

/** The tier whose rating is nearest the score (ties round up). */
export function rarityOf(score: number): Rarity {
  if (score < 3) return "common";
  if (score < 5) return "uncommon";
  if (score < 7) return "rare";
  if (score < 9) return "epic";
  return "legendary";
}

/** Flips data-scores on <html> and remembers it. app/layout.tsx applies it before first paint. */
export function toggleRarityScores() {
  const root = document.documentElement;
  if (root.dataset.scores === "rarity") delete root.dataset.scores;
  else root.dataset.scores = "rarity";
  try {
    localStorage.setItem("scores", root.dataset.scores ?? "number");
  } catch {}
}
