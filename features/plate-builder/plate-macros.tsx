import type { MenuDish, Nutrition } from "@slopkins/core/menu-types";
import { mealTotals } from "@slopkins/core/nutrition";
import { CALORIE_TARGETS, PROTEIN_GOALS, type Preferences } from "./build";

/** One dish's macros for one serving, for the line under its name: "668 cal · 53g protein · 61g carbs · 28g fat". */
export function dishMacros(dish: MenuDish) {
  const n = dish.nutrition;
  const parts = [
    n.calories !== null && `${n.calories} cal`,
    n.protein !== null && `${n.protein}g protein`,
    n.carbs !== null && `${n.carbs}g carbs`,
    n.fat !== null && `${n.fat}g fat`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No nutrition listed";
}

const MAIN_STATS: { key: keyof Nutrition; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

const MORE_STATS: { key: keyof Nutrition; label: string; unit: string }[] = [
  { key: "fiber", label: "Fiber", unit: "g" },
  { key: "sugar", label: "Sugar", unit: "g" },
  { key: "sodium", label: "Sodium", unit: "mg" },
];

/**
 * The whole plate's macros, one serving of each dish, for someone who said
 * macros matter: calories, protein, carbs and fat up top, then fiber, sugar and
 * sodium, and whether it lands in the calorie range they picked.
 */
export function PlateMacros({
  dishes,
  goal,
  extraForCalories = false,
}: {
  dishes: MenuDish[];
  goal: NonNullable<Preferences["macros"]>;
  /** The builder added a third side to reach the calorie range. */
  extraForCalories?: boolean;
}) {
  const { nutrition, incomplete } = mealTotals(dishes.map((dish) => ({ dish, servings: 1 })));
  if (nutrition.calories === null) return null;
  const range = CALORIE_TARGETS.find((t) => t.value === goal.calories)!;
  const fits = nutrition.calories >= range.min && nutrition.calories <= range.max;
  const proteinLabel = PROTEIN_GOALS.find((p) => p.value === goal.protein)!.label.toLowerCase();
  const more = MORE_STATS.filter((stat) => nutrition[stat.key] !== null);
  const missing = [...MAIN_STATS, ...MORE_STATS].filter((stat) => incomplete.has(stat.key)).map((stat) => stat.label.toLowerCase());

  return (
    <div className="mt-3 border-t border-gray-300/50 pt-3">
      <dl className="grid grid-cols-4 gap-2">
        {MAIN_STATS.map((stat) => (
          <div key={stat.key}>
            <dt className="text-[12px] text-gray-500">{stat.label}</dt>
            <dd className="font-serif text-[1.15rem] tabular-nums leading-tight">
              {nutrition[stat.key] ?? "–"}
              {nutrition[stat.key] !== null && stat.unit}
            </dd>
          </div>
        ))}
      </dl>
      {more.length > 0 && (
        <p className="mt-2 text-[13px] tabular-nums text-gray-500">
          {more.map((stat) => `${stat.label} ${nutrition[stat.key]!.toLocaleString()}${stat.unit}`).join(" · ")}
        </p>
      )}
      <p className="mt-1 text-[13px] text-gray-500">
        One serving of each.{" "}
        {fits ? `Fits your ${range.label.toLowerCase()} cal goal` : `Outside your ${range.label.toLowerCase()} cal goal`}, {proteinLabel}.
        {extraForCalories && (fits ? " Added a fourth dish to reach it." : " Added a fourth dish to get closer.")}
        {missing.length > 0 && ` Some dishes don't list ${missing.join(", ")}, so those totals run low.`}
      </p>
    </div>
  );
}
