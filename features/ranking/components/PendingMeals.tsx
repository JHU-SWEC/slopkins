import Link from "next/link";
import { connection } from "next/server";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { mealTitle } from "../format";
import { getMealsWithPendingDishes } from "../queries";
import type { MealWithDishes } from "../types";
import { listBox } from "./styles";

/** Reminds the user about logged plates they haven't ranked or skipped yet. Render in Suspense. */
export default async function PendingMeals() {
  // The sign-in check reads the clock, which needs a real request.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) return null;
  return <PendingMealsList meals={await getMealsWithPendingDishes(supabase, user.id)} />;
}

/** The reminder rows, for a page that already fetched the meals alongside its other reads. */
export function PendingMealsList({ meals }: { meals: MealWithDishes[] }) {
  if (meals.length === 0) return null;
  return (
    <ul className={`mt-6 ${listBox}`}>
      {meals.map((meal) => (
        <li key={meal.id}>
          <Link href={`/rank?meal=${meal.id}`} className="flex items-center justify-between gap-4 py-3.5 transition hover:opacity-70">
            <div>
              <p className="font-serif text-[1.19rem] leading-tight">A plate to rank</p>
              <p className="mt-0.5 text-[13px] text-gray-500">{mealTitle(meal)}</p>
            </div>
            <span className="text-sm text-foreground underline decoration-gray-300 underline-offset-4">Rank it</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
