import Link from "next/link";
import { Suspense } from "react";
import ServingNow from "@/features/dining/serving-now";
import { halls } from "@slopkins/core/halls";

/**
 * The right-hand column on wide screens: what's good at each hall right now.
 * Each hall's line streams in on its own (the menus are cached; one scores
 * query each). Rendered by the app layout (see PageRail).
 */
export function TodaysMenu() {
  return (
    <aside aria-label="Best right now" className="sticky top-8 mt-2">
      <h2 className="winter-holly text-[13px] font-medium text-gray-500">Best right now</h2>
      <ul className="mt-2">
        {halls.map((hall) => (
          <li key={hall.slug} className="border-b border-gray-200">
            <Link href={`/dining/${hall.slug}`} className="block py-4 transition hover:opacity-70">
              <span className="font-serif text-[1.2rem] leading-none">{hall.name}</span>
              <Suspense>
                <ServingNow hall={hall} />
              </Suspense>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
