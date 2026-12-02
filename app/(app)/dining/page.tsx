import Link from "next/link";
import { Suspense } from "react";
import ServingNow from "@/features/dining/serving-now";
import PendingMeals from "@/features/ranking/components/PendingMeals";
import { halls } from "@/lib/halls";
import { PAGE_TITLE } from "@/lib/ui";

export default function Dining() {
  return (
    <>
      <h1 className={PAGE_TITLE}>Dining halls</h1>
      <p className="mt-1 text-gray-500">Where did you just eat?</p>

      {/* Logged meals with dishes still waiting to be ranked. */}
      <Suspense>
        <PendingMeals />
      </Suspense>

      <ul className="mt-6 space-y-3">
        {halls.map((hall) => (
          <li key={hall.slug}>
            <Link
              href={`/dining/${hall.slug}`}
              className="flex items-center justify-between rounded-2xl border border-gray-200 px-4 py-4 transition hover:border-gray-300 hover:bg-gray-50"
            >
              <div className="min-w-0">
                <p className="font-semibold text-heritage-blue dark:text-white">{hall.name}</p>
                <p className="text-sm text-gray-500">{hall.description}</p>
                {/* Top-rated mains being served now; streams in after the card. */}
                <Suspense>
                  <ServingNow hall={hall} />
                </Suspense>
              </div>
              <span className="text-gray-300">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
