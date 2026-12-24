import { RARITIES, rarityOf } from "../rarity";
import { formatScore } from "@slopkins/core/ranking/score";
import type { Sentiment } from "@slopkins/core/ranking/types";
import { SENTIMENT_STYLES } from "./styles";

/**
 * A score as a number in the display serif, in its verdict color (or the
 * rarity tier's name, per settings). The one way scores are shown, so
 * they look the same everywhere. The rarity name uses the number's size
 * and weight. Medium weight: at regular, a colored number reads fainter
 * than the ink text beside it.
 */
export function SerifScore({
  score,
  sentiment,
  className = "text-[1.25rem]",
}: {
  score: number;
  sentiment: Sentiment;
  className?: string;
}) {
  const rarity = RARITIES[rarityOf(score)];
  return (
    <span className={`shrink-0 font-serif font-medium leading-none tabular-nums ${SENTIMENT_STYLES[sentiment].number} ${rarity.number} ${className}`}>
      <span className="rarity:hidden">{formatScore(score)}</span>
      <span className="hidden rarity:inline">{rarity.name}</span>
    </span>
  );
}
