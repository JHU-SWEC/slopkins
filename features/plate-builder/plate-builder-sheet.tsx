"use client";

import { useEffect, useRef, useState } from "react";
import {
  CALORIE_TARGETS,
  CRAVINGS,
  DIETS,
  PROTEIN_GOALS,
  type CalorieTarget,
  type Craving,
  type Diet,
  type Preferences,
  type ProteinGoal,
} from "./build";
import { loadHiddenList, unhideDish, type HiddenDish } from "./hidden";

const STORAGE_KEY = "slopkins:plate-builder";

type Answers = {
  craving: Craving | null;
  diets: Diet[];
  macrosMatter: boolean | null;
  protein: ProteinGoal | null;
  calories: CalorieTarget | null;
};

const EMPTY: Answers = { craving: null, diets: [], macrosMatter: null, protein: null, calories: null };

type Step = "craving" | "diets" | "macros" | "protein" | "calories";

/** The questions to ask: macros only on a menu with nutrition, protein and calories only if they matter. */
function stepsFor(answers: Answers, hasNutrition: boolean): Step[] {
  if (!hasNutrition) return ["craving", "diets"];
  return answers.macrosMatter ? ["craving", "diets", "macros", "protein", "calories"] : ["craving", "diets", "macros"];
}

/** Last time's answers, so a regular can tap straight through. */
function loadAnswers(): Answers {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return EMPTY;
    return {
      craving: CRAVINGS.some((c) => c.value === saved.craving) ? saved.craving : null,
      diets: Array.isArray(saved.diets) ? saved.diets.filter((d: unknown) => DIETS.some((x) => x.value === d)) : [],
      macrosMatter: typeof saved.macrosMatter === "boolean" ? saved.macrosMatter : null,
      protein: PROTEIN_GOALS.some((p) => p.value === saved.protein) ? saved.protein : null,
      calories: CALORIE_TARGETS.some((c) => c.value === saved.calories) ? saved.calories : null,
    };
  } catch {
    return EMPTY;
  }
}

/**
 * The questions behind "Build me a plate", one per step: what you're in the
 * mood for, dietary needs, whether macros matter (only when the menu posts
 * nutrition), and if so a protein goal and calorie range.
 */
export function PlateBuilderSheet({
  open,
  hasNutrition,
  onClose,
  onBuild,
}: {
  open: boolean;
  /** The menu posts nutrition; without it the macros questions are skipped. */
  hasNutrition: boolean;
  onClose: () => void;
  onBuild: (prefs: Preferences) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const [step, setStep] = useState<Step>("craving");
  // Dishes you've hidden from built plates, listed on demand so they can come back.
  const [hidden, setHidden] = useState<HiddenDish[]>([]);
  const [showHidden, setShowHidden] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Each opening starts over at the first question, with last time's answers picked.
      setAnswers(loadAnswers());
      setStep("craving");
      setHidden(loadHiddenList());
      setShowHidden(false);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // A page Next hides stays mounted: never leave a modal open behind it.
  useEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  const steps = stepsFor(answers, hasNutrition);
  const index = steps.indexOf(step);

  function finish(next: Answers) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode or full storage: the answers just aren't remembered.
    }
    onBuild({
      craving: next.craving ?? "any",
      diets: next.diets,
      macros: hasNutrition && next.macrosMatter && next.protein && next.calories
        ? { protein: next.protein, calories: next.calories }
        : null,
    });
  }

  /** Save an answer and move on; the last question builds the plate. */
  function answer(patch: Partial<Answers>) {
    const next = { ...answers, ...patch };
    setAnswers(next);
    const nextSteps = stepsFor(next, hasNutrition);
    const following = nextSteps[nextSteps.indexOf(step) + 1];
    if (following) setStep(following);
    else finish(next);
  }

  function toggleDiet(diet: Diet) {
    setAnswers((prev) => ({
      ...prev,
      diets: prev.diets.includes(diet) ? prev.diets.filter((d) => d !== diet) : [...prev.diets, diet],
    }));
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      aria-labelledby="plate-builder-title"
      className="mx-auto mb-0 mt-auto w-full max-w-md rounded-t-[26px] bg-background p-0 text-foreground backdrop:bg-black/30 md:m-auto md:rounded-[26px]"
    >
      {open && (
        <div className="p-6 pb-8">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-gray-500">
                Build me a plate · {index + 1} of {steps.length}
              </p>
              <h2 id="plate-builder-title" className="mt-1 font-serif text-[1.5rem] leading-[1.1]">
                {step === "craving" && "What are you in the mood for?"}
                {step === "diets" && "Any dietary needs?"}
                {step === "macros" && "Do the macros of your meal matter to you?"}
                {step === "protein" && "How much protein?"}
                {step === "calories" && "About how many calories?"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 grid size-10 place-items-center text-gray-400 hover:text-foreground"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" className="size-4">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          <div className="mt-5">
            {step === "craving" && (
              <Choices options={CRAVINGS} value={answers.craving} onPick={(craving) => answer({ craving })} />
            )}
            {step === "diets" && (
              <>
                <p className="-mt-2 mb-3 text-[13px] text-gray-500">
                  Pick any that apply. Based on the menu&apos;s labels, so check a dish&apos;s label if an allergy matters.
                </p>
                <div className="flex flex-wrap gap-2">
                  {DIETS.map((diet) => {
                    const on = answers.diets.includes(diet.value);
                    return (
                      <button
                        key={diet.value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleDiet(diet.value)}
                        className={`rounded-full border px-4 py-2 text-[15px] transition ${
                          on ? "border-foreground bg-foreground text-background" : "border-gray-300 hover:bg-gray-100"
                        }`}
                      >
                        {diet.label}
                      </button>
                    );
                  })}
                </div>
                <PrimaryButton onClick={() => answer({})}>
                  {answers.diets.length ? "Next" : "None, next"}
                </PrimaryButton>
              </>
            )}
            {step === "macros" && (
              <Choices
                options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No, just good food" }]}
                value={answers.macrosMatter === null ? null : answers.macrosMatter ? "yes" : "no"}
                onPick={(value) => answer({ macrosMatter: value === "yes" })}
              />
            )}
            {step === "protein" && (
              <Choices options={PROTEIN_GOALS} value={answers.protein} onPick={(protein) => answer({ protein })} />
            )}
            {step === "calories" && (
              <Choices
                options={CALORIE_TARGETS.map((t) => ({ value: t.value, label: `${t.label} cal` }))}
                value={answers.calories}
                onPick={(calories) => answer({ calories })}
              />
            )}
          </div>

          {index > 0 && (
            <button
              type="button"
              onClick={() => setStep(steps[index - 1])}
              className="mt-4 text-sm text-gray-500 hover:text-foreground"
            >
              ← Back
            </button>
          )}
          {step === "craving" && hidden.length > 0 && (
            <div className="mt-4 text-[13px] text-gray-400">
              <button
                type="button"
                aria-expanded={showHidden}
                onClick={() => setShowHidden(!showHidden)}
                className="underline underline-offset-4 hover:text-foreground"
              >
                {hidden.length} {hidden.length === 1 ? "dish" : "dishes"} hidden from built plates
              </button>
              {showHidden && (
                <ul className="mt-2 max-h-48 overflow-y-auto">
                  {hidden.map((dish) => (
                    <li key={dish.id} className="flex items-center gap-3 border-b border-gray-200 py-1.5 last:border-b-0">
                      <span className="min-w-0 flex-1 truncate text-gray-600">{dish.name}</span>
                      <button
                        type="button"
                        onClick={() => setHidden(unhideDish(dish.id))}
                        className="shrink-0 text-foreground hover:underline"
                      >
                        Unhide
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

/** One answer per tap; the current answer (last time's, at first) is checked. */
function Choices<T extends string>({
  options,
  value,
  onPick,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onPick: (value: T) => void;
}) {
  return (
    <div className="grid gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onPick(option.value)}
          className={`flex h-12 items-center justify-between rounded-2xl border px-4 text-left text-[15px] transition hover:bg-gray-100 ${
            value === option.value ? "border-foreground" : "border-gray-300"
          }`}
        >
          {option.label}
          {value === option.value && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
              <path d="m5 12 5 5 9-10" />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}

function PrimaryButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85"
    >
      {children}
    </button>
  );
}
