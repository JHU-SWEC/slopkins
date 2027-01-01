import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { loginPath } from "@/features/auth-social/return-path";
import { Suspense } from "react";
import RankMeal, { RankDraft } from "@/features/ranking/components/RankMeal";
import { getMeal, getRankedPlates } from "@slopkins/core/ranking/queries";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { button } from "@/lib/ui";

// Step two of logging: rank the plate as a whole. /rank ranks the meal just
// picked on a menu (saved only once ranked); /rank?meal=<id> ranks an older
// plate that was saved unranked, and with &change=1 ranks one again.
export default function RankPage({ searchParams }: PageProps<"/rank">) {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">Rank your plate</h1>
      <Suspense fallback={<div className="mt-16 h-40 animate-pulse rounded-3xl bg-gray-100" />}>
        <RankQueue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function RankQueue({ searchParams }: { searchParams: PageProps<"/rank">["searchParams"] }) {
  const { meal: mealParam, change } = await searchParams;
  // The sign-in check reads the clock, which needs a real request.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  const mealId = Number(mealParam);
  if (!user) redirect(loginPath(mealParam ? `/rank?meal=${mealId}${change === "1" ? "&change=1" : ""}` : "/rank"));

  // No ?meal: a meal just picked on a menu, not saved until it's ranked.
  if (!mealParam) return <RankDraft list={await getRankedPlates(supabase, user.id)} />;

  // ?meal=<id>: an older plate that was saved before ranking and is still waiting, or one to rank again.
  const [meal, list] = await Promise.all([
    getMeal(supabase, mealId),
    getRankedPlates(supabase, user.id),
  ]);

  // Meals are public, but only your own can be ranked.
  if (!meal || meal.user_id !== user.id) {
    return (
      <div className="mt-16">
        <p className="font-serif text-[1.5rem] leading-tight text-gray-500">That meal couldn&apos;t be found.</p>
        <Link href="/dining" className={`mt-8 ${button("primary")}`}>
          Go to the menu
        </Link>
      </div>
    );
  }

  return <RankMeal key={meal.id} meal={meal} list={list} change={change === "1"} />;
}
