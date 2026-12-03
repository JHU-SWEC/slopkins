import { RARITIES, rarityOf } from "../rarity";
import { formatScore } from "../score";
import type { Sentiment } from "../types";
import { SENTIMENT_STYLES } from "./styles";

const SIZES = {
  // A row in the profile's Rankings list (the feed post's size).
  sm: "size-11 text-sm",
  // A smaller plate card.
  md: "size-12 text-base",
  // The result screen right after ranking.
  lg: "size-16 text-xl",
};

// With loot rarity on, the circle widens into a pill to fit the tier's name.
const RARITY_SIZES = {
  sm: "rarity:h-8 rarity:w-auto rarity:px-3 rarity:text-xs",
  md: "rarity:h-9 rarity:w-auto rarity:px-3.5 rarity:text-sm",
  lg: "rarity:h-11 rarity:w-auto rarity:px-4 rarity:text-base",
};

const LOOKS = {
  // Same as the score on feed posts: light gray ring, number in its verdict color.
  ring: "border-[1.5px] border-gray-200 font-semibold",
  // Ringed in the verdict color with a shadow, to sit on top of a photo.
  bold: "border-current font-bold shadow-lg",
};

const BOLD_BORDER = { sm: "border-2", md: "border-2", lg: "border-[3px]" };

/**
 * A plate's score as a white circle with the number in its verdict color.
 * With loot rarity scores on (settings), a pill with just the tier's name in
 * its color; CSS picks which, so the server needn't know the setting.
 * `pop` animates it in (the result screen).
 */
export function ScoreCircle({
  score,
  sentiment,
  size = "md",
  look = "bold",
  pop = false,
}: {
  score: number;
  sentiment: Sentiment;
  size?: keyof typeof SIZES;
  look?: keyof typeof LOOKS;
  pop?: boolean;
}) {
  const rarity = RARITIES[rarityOf(score)];
  return (
    <span
      title="Plate score"
      className={`grid shrink-0 place-items-center rounded-full bg-white tracking-tight tabular-nums ${SIZES[size]} ${RARITY_SIZES[size]} ${
        LOOKS[look]
      } ${look === "bold" ? BOLD_BORDER[size] : ""} ${SENTIMENT_STYLES[sentiment].number} ${rarity.number} ${
        pop ? "transition delay-300 duration-500 ease-out starting:scale-0 starting:opacity-0 motion-reduce:transition-none" : ""
      }`}
    >
      <span className="rarity:hidden">
        {formatScore(score)}
        <span className="sr-only"> out of 10</span>
      </span>
      <span className="hidden rarity:inline">{rarity.name}</span>
    </span>
  );
}

/**
 * A score as a number in the display serif, in its verdict color (or the
 * rarity tier's name, per settings). For lists and posts, where a circle
 * would be a box too many.
 */
export function SerifScore({
  score,
  sentiment,
  className = "text-[1.54rem]",
}: {
  score: number;
  sentiment: Sentiment;
  className?: string;
}) {
  const rarity = RARITIES[rarityOf(score)];
  return (
    <span className={`shrink-0 font-serif leading-none tabular-nums ${SENTIMENT_STYLES[sentiment].number} ${rarity.number} ${className}`}>
      <span className="rarity:hidden">{formatScore(score)}</span>
      <span className="hidden text-[0.6em] rarity:inline">{rarity.name}</span>
    </span>
  );
}
