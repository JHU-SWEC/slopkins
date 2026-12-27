import { fits, type BuiltPlate, type Diet, type Preferences } from "@/features/plate-builder/build";
import { dishMacros, PlateMacros } from "@/features/plate-builder/plate-macros";
import { sauceSuggestions } from "@/features/plate-builder/sauces";
import { ArrowRightIcon } from "@/lib/icons";
import { stationLabel } from "@slopkins/core/halls";
import type { MenuDish, MenuTab } from "@slopkins/core/menu-types";
import { mealTotals } from "@slopkins/core/nutrition";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { Score } from "./dish-marks";

/** What "Build me a plate" came up with for one meal tab's plate; `index` is the one on your plate. */
export type Built = {
  plateKey: string;
  prefs: Preferences;
  plates: BuiltPlate[];
  index: number;
  note: string | null;
};

export function NothingFits({ mealLabel, hidden, onUndoHide }: {
  mealLabel: string;
  /** The dish just hidden from built plates, while it can be undone. */
  hidden: MenuDish | undefined;
  onUndoHide: () => void;
}) {
  return (
    <p role="status" className="mt-2 text-sm text-gray-500">
      Nothing on {mealLabel.toLowerCase()} fits those answers. Try fewer dietary needs.
      {hidden && (
        <>
          {" "}
          <button type="button" onClick={onUndoHide} className="font-medium text-foreground hover:underline">
            Undo hiding {hidden.name}
          </button>
        </>
      )}
    </p>
  );
}

/**
 * The plate the builder made, right under its button: what's on your plate
 * now, so edits show here too.
 */
export function BuiltPlateCard({
  built,
  picks,
  tab,
  scores,
  showMacros,
  hidden,
  locked,
  busy,
  onDismiss,
  onHide,
  onUndoHide,
  onTryAnother,
  onRate,
}: {
  built: Built;
  picks: MenuDish[];
  tab: MenuTab;
  scores: Record<number, DishScore>;
  showMacros: boolean;
  /** The dish just hidden from built plates, while it can be undone. */
  hidden: MenuDish | undefined;
  /** On the way to /rank: the plate can't change. */
  locked: boolean;
  /** Can't be rated yet. */
  busy: boolean;
  onDismiss: () => void;
  onHide: (dish: MenuDish) => void;
  onUndoHide: () => void;
  onTryAnother: () => void;
  onRate: () => void;
}) {
  const { macros, diets } = built.prefs;
  const current = built.plates[built.index];
  // The plate is still the one built: no dish swapped since.
  const untouched = picks.length === current.sides.length + 1 &&
    [current.main, ...current.sides].every((dish) => picks.some((pick) => pick.id === dish.id));
  const totals = mealTotals(picks.map((dish) => ({ dish, servings: 1 }))).nutrition;

  return (
    <section role="status" aria-label="Your built plate" className="mt-4 rounded-xl bg-gray-50 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] text-gray-500">Built for you</h2>
        <button type="button" onClick={onDismiss} className="text-[13px] text-gray-400 hover:text-foreground">
          Hide
        </button>
      </div>
      {built.note && <p className="mt-1 text-sm text-gray-500">{built.note}</p>}
      {hidden && (
        <p role="status" className="mt-2 flex items-baseline gap-3 rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-gray-600">
          <span className="min-w-0 flex-1">{hidden.name} hidden from Build a plate</span>
          <button type="button" onClick={onUndoHide} className="shrink-0 font-medium text-foreground hover:underline">
            Undo
          </button>
        </p>
      )}
      <ul className="mt-2">
        {picks.map((dish) => (
          <li key={dish.id} className="flex items-baseline gap-3 border-b border-gray-300/50 py-2 last:border-b-0">
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 font-serif text-[1.05rem] leading-tight">{dish.name}</span>
                {scores[dish.id] && <Score score={scores[dish.id]} />}
              </span>
              <span className="block text-[13px] text-gray-500">{stationLabel(dish.station, tab.meal)}</span>
              {/* Said macros matter: each dish's, one serving. */}
              {macros && (
                <span className="block text-[13px] tabular-nums text-gray-500">{dishMacros(dish)}</span>
              )}
              <SauceLine dish={dish} menu={tab.dishes} meal={tab.meal} diets={diets} />
            </span>
            {!macros && showMacros && dish.calories !== null && (
              <span className="shrink-0 text-[13px] tabular-nums text-gray-500">{dish.calories} cal</span>
            )}
            <button
              type="button"
              onClick={() => onHide(dish)}
              disabled={locked}
              aria-label={`Don't build plates with ${dish.name}`}
              title="Don't use in built plates"
              className="-my-1 -mr-1 grid size-8 shrink-0 place-items-center self-center text-gray-400 transition hover:text-foreground disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.9 0 3.6-.6 5-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      {macros && (
        <PlateMacros
          dishes={picks}
          goal={macros}
          extraForCalories={untouched && current.extraForCalories}
        />
      )}
      {!macros && showMacros && totals.calories !== null && (
        <p className="mt-1 text-[13px] text-gray-500">
          About {totals.calories} cal · {totals.protein ?? 0}g protein
        </p>
      )}
      <p className="mt-2 text-[13px] text-gray-500">Tap dishes on the menu to swap anything.</p>
      <div className="mt-3 flex gap-2">
        {built.plates.length > 1 && (
          <button
            type="button"
            onClick={onTryAnother}
            disabled={locked}
            className="flex h-11 flex-1 items-center justify-center rounded-full border border-gray-300 text-[15px] transition hover:bg-gray-100 disabled:opacity-40"
          >
            Try another
          </button>
        )}
        <button
          type="button"
          onClick={onRate}
          disabled={busy}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:opacity-40"
        >
          Rate it
          <ArrowRightIcon />
        </button>
      </div>
    </section>
  );
}

/**
 * Built plates: "Try with Buffalo Sauce (Passport) or Ranch Dressing", from
 * sauces on this menu; the station shows when it's not the dish's own.
 */
function SauceLine({ dish, menu, meal, diets }: { dish: MenuDish; menu: MenuDish[]; meal: MenuTab["meal"]; diets: Diet[] }) {
  const sauces = sauceSuggestions(dish, menu, (sauce) => diets.every((diet) => fits(sauce, diet)));
  if (sauces.length === 0) return null;
  return (
    <span className="block text-[13px] text-gray-500">
      Try with{" "}
      {sauces.map((sauce, index) => (
        <span key={sauce.id}>
          {index > 0 && " or "}
          <span className="text-gray-600">{sauce.name}</span>
          {sauce.station !== dish.station && <span className="text-gray-400"> ({stationLabel(sauce.station, meal)})</span>}
        </span>
      ))}
    </span>
  );
}
