import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { useModal } from "@/lib/dialog";
import { CloseIcon } from "@/lib/icons";
import type { MenuDish } from "@slopkins/core/menu-types";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { bandOf, formatScore } from "@slopkins/core/ranking/score";
import { DishPlates } from "./dish-plates";

/**
 * A dish up close: where it's served, its score, and (signed in) favorite,
 * Want to try and its nutrition label, and the best-liked plates it was on.
 * A sheet from the bottom on phones.
 */
export function DishSheet({
  dish,
  station,
  score,
  showMacros,
  signedIn,
  onClose,
  onNutrition,
  children,
}: {
  dish: MenuDish | null;
  /** The dish's station as shown (see stationLabel). */
  station: string;
  score: DishScore | undefined;
  showMacros: boolean;
  signedIn: boolean;
  onClose: () => void;
  onNutrition: (dish: MenuDish) => void;
  children?: React.ReactNode;
}) {
  const ref = useModal(dish !== null);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="mx-auto mb-0 mt-auto max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] bg-background p-0 text-foreground backdrop:bg-black/30 md:m-auto md:rounded-[26px]"
    >
      {dish && (
        <div className="p-6 pb-8">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-[1.5rem] leading-[1.05]">{dish.name}</h2>
              <p className="mt-1.5 text-sm text-gray-500">{station}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 grid size-10 place-items-center text-gray-400 hover:text-foreground"
            >
              <CloseIcon />
            </button>
          </div>
          <p className="mt-4 text-[15px] text-gray-600">
            {score ? (
              <>
                <span className={`font-serif text-[1.14rem] font-medium tabular-nums ${SENTIMENT_STYLES[bandOf(score.score)].number}`}>
                  {formatScore(score.score)}
                </span>{" "}
                from {score.plates === 1 ? "1 plate" : `${score.plates} plates`}
              </>
            ) : (
              "No scores yet. Be the first to try it."
            )}
          </p>
          {dish.tags.length > 0 && <p className="mt-2 text-[13px] text-gray-500">{dish.tags.join(" · ")}</p>}
          {/* Not only for a scored dish: its plates may be under another of its
              Nutrislice ids. Keyed so each dish starts fresh. */}
          <DishPlates key={dish.id} name={dish.name} />
          {children}
          {/* No label to show for items without nutrition (the BLC cafe's). */}
          {signedIn && Object.values(dish.nutrition).some((value) => value !== null) && (
            <button
              type="button"
              onClick={() => onNutrition(dish)}
              className="mt-5 text-sm text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
            >
              {showMacros && dish.calories !== null ? `Nutrition facts · ${dish.calories} cal` : "Nutrition facts"}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
