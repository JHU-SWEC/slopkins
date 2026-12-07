/**
 * Optional "loot rarity" display for scores, toggled in the settings menu.
 * Each tier stands for a rating (2, 4, 6, 8, 10); a score shows as the name
 * of the nearest one, in the tier's color. Display only: stored scores stay 0–10.
 */
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

/**
 * Same shape as SENTIMENT_STYLES, as `rarity:` variants so they override the
 * verdict colors only while the setting is on. `score`: a filled badge.
 * `number`: just the number's color. The colors are --rarity-* in
 * app/globals.css, with their own dark-mode values.
 */
export const RARITIES: Record<Rarity, { name: string; rating: number; score: string; number: string }> = {
  common: { name: "Common", rating: 2, score: "rarity:bg-rarity-common", number: "rarity:text-rarity-common" },
  uncommon: { name: "Uncommon", rating: 4, score: "rarity:bg-rarity-uncommon", number: "rarity:text-rarity-uncommon" },
  rare: { name: "Rare", rating: 6, score: "rarity:bg-rarity-rare", number: "rarity:text-rarity-rare" },
  epic: { name: "Epic", rating: 8, score: "rarity:bg-rarity-epic", number: "rarity:text-rarity-epic" },
  legendary: { name: "Legendary", rating: 10, score: "rarity:bg-rarity-legendary", number: "rarity:text-rarity-legendary" },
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
