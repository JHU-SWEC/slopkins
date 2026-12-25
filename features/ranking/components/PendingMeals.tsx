import Link from "next/link";
import { mealTitle } from "@slopkins/core/ranking/format";
import type { MealWithDishes } from "@slopkins/core/ranking/types";
import { listBox } from "./styles";

/** Reminds you about plates you logged before ranking came first and haven't ranked yet. */
export function PendingMealsList({ meals }: { meals: MealWithDishes[] }) {
  if (meals.length === 0) return null;
  return (
    <ul className={`mt-6 ${listBox}`}>
      {meals.map((meal) => (
        <li key={meal.id}>
          <Link href={`/rank?meal=${meal.id}`} className="flex items-center justify-between gap-4 py-3.5 transition hover:opacity-70">
            <div>
              <p className="font-serif text-[1.09rem] leading-tight">A plate to rank</p>
              <p className="mt-0.5 text-[13px] text-gray-500">{mealTitle(meal)}</p>
            </div>
            <span className="text-sm text-foreground underline decoration-gray-300 underline-offset-4">Rank it</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
