import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { RARITIES, rarityOf } from "@/features/ranking/rarity";
import { CheckIcon } from "@/lib/icons";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { bandOf, formatScore } from "@slopkins/core/ranking/score";

/** A dish's average score in its verdict color (or its rarity name, per settings). */
export function Score({ score }: { score: DishScore }) {
  const plates = score.plates === 1 ? "1 plate" : `${score.plates} plates`;
  const rarity = RARITIES[rarityOf(score.score)];
  return (
    <span
      title={`Average Slopkins score · ${plates}`}
      className={`shrink-0 font-medium tabular-nums text-[14.5px] ${SENTIMENT_STYLES[bandOf(score.score)].number} ${rarity.number}`}
    >
      <span className="rarity:hidden">{formatScore(score.score)}</span>
      <span className="hidden rarity:inline">{rarity.name}</span>
      <span className="sr-only"> average score, from {plates}</span>
    </span>
  );
}

/** The round mark at the end of a row: an ink check when it's on your plate. */
export function PickMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-meal-guide-checkbox
      className={`relative grid size-5 shrink-0 place-items-center rounded-full transition ${
        on ? "bg-slopkins-blue text-on-slopkins-blue" : "border border-gray-300"
      }`}
    >
      <span
        className="pointer-events-none absolute inset-0.5 rounded-full bg-slopkins-blue"
        style={{ opacity: "var(--meal-guide-checkbox-opacity, 0)" }}
      />
      {on && <CheckIcon className="relative size-3" />}
    </span>
  );
}
