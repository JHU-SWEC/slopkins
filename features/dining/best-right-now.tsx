import Link from "next/link";
import { topPicks } from "@/features/dining/serving-now";
import { halls } from "@slopkins/core/halls";

/**
 * One quiet line for the landing page: the best-rated main being served
 * anywhere right now, e.g. "Best right now: Hamburger at FFC". Real data is
 * the hook, so it renders nothing when no hall has a liked-band pick.
 * Render in Suspense (calls connection() via topPicks).
 */
export async function BestRightNow() {
  const tops = await Promise.all(halls.map(async (hall) => ({ hall, top: await topPicks(hall, 1) })));
  const best = tops
    .flatMap(({ hall, top }) => (top ? [{ hall, pick: top.picks[0] }] : []))
    .sort((a, b) => b.pick.score - a.pick.score || b.pick.plates - a.pick.plates)[0];
  if (!best) return null;

  return (
    <Link
      href={`/dining/${best.hall.slug}`}
      className="text-sm text-gray-500 text-pretty transition-opacity duration-700 hover:text-foreground starting:opacity-0"
    >
      Best right now: <span className="text-foreground">{best.pick.name}</span> at {best.hall.name}
    </Link>
  );
}
