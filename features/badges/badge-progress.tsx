import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getBadges } from "@slopkins/core/badges/queries";
import { BadgeRow } from "./profile-badges";

const SHOWN = 3;

// On the feed: how many badges you've earned and the few you're closest to.
export async function BadgeProgress({ userId }: { userId: string }) {
  const { badges } = await getBadges(await createClient(), userId);
  const earned = badges.filter((b) => b.earned).length;
  const next = badges
    .filter((b) => !b.earned)
    .sort((a, b) => b.progress / b.goal - a.progress / a.goal)
    .slice(0, SHOWN);

  return (
    <section aria-labelledby="badge-progress" className="mt-4 md:mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="badge-progress" className="font-semibold text-gray-900">
          Badge progress
        </h2>
        <Link href="/profile" className="text-sm text-gray-500 transition hover:text-brand">
          {earned} of {badges.length} earned ›
        </Link>
      </div>
      {next.length > 0 ? (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {next.map((b) => (
            <BadgeRow key={b.id} badge={b} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-gray-500">You&apos;ve earned every badge. 🎉</p>
      )}
    </section>
  );
}
