import { createClient } from "@/lib/supabase/server";
import { getBadges } from "@slopkins/core/badges/queries";
import { MAX_FEATURED, type Badge } from "@slopkins/core/badges/badges";
import { FeatureToggle } from "./feature-toggle";
import { BadgePager } from "./badge-pager";

// Earned badges are tinted Slopkins blue; locked ones are faded and gray.
const EARNED = "border-slopkins-blue/30 bg-slopkins-blue/5";

// The badges they've picked (up to MAX_FEATURED), as tags under the profile
// header. The owner can open the full list, locked ones included, to pick them.
export async function ProfileBadges({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const { badges, featured } = await getBadges(await createClient(), userId);
  if (!isOwner && featured.length === 0) return null;
  const earned = badges.filter((b) => b.earned).length;
  const shown = new Set(featured.map((b) => b.id));

  return (
    <section aria-label="Badges" className="mt-5">
      {featured.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {featured.map((b) => (
            <li
              key={b.id}
              title={b.description}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold text-slopkins-blue ${EARNED}`}
            >
              <span aria-hidden="true">{b.icon}</span>
              {b.name}
            </li>
          ))}
        </ul>
      )}
      {isOwner && (
        <details className="group mt-2 text-sm">
          <summary className="cursor-pointer list-none text-gray-500 transition hover:text-brand">
            {earned} of {badges.length} badges
            {earned > 0 && ` · ${shown.size} of ${MAX_FEATURED} on your profile`} ·{" "}
            <span className="font-semibold text-brand group-open:hidden">See all ›</span>
            <span className="hidden font-semibold text-brand group-open:inline">Hide</span>
          </summary>
          {/* Earned first, then the closest to unlocking. */}
          <BadgePager
            rows={[...badges]
              .sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress / b.goal - a.progress / a.goal)
              .map((b) => (
                <BadgeRow key={b.id} badge={b} toggle={b.earned ? shown.has(b.id) : undefined} />
              ))}
          />
        </details>
      )}
    </section>
  );
}

/** `toggle`: whether it's shown on the profile, when the owner can change that. */
export function BadgeRow({ badge: b, toggle }: { badge: Badge; toggle?: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-xl border p-3 ${b.earned ? EARNED : "border-gray-200 opacity-60"}`}>
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full text-2xl ${b.earned ? "bg-slopkins-blue/10" : "bg-gray-100 grayscale"}`}
      >
        {b.icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${b.earned ? "text-slopkins-blue" : "text-gray-900"}`}>
          {b.name}
          <span className="sr-only">{b.earned ? " (earned)" : " (locked)"}</span>
        </p>
        <p className="text-xs text-gray-500">{b.description}</p>
        {!b.earned && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-gray-400" style={{ width: `${(b.progress / b.goal) * 100}%` }} />
            </div>
            <span className="text-xs tabular-nums text-gray-500">
              {b.progress}/{b.goal}
            </span>
          </div>
        )}
      </div>
      {toggle !== undefined && <FeatureToggle badgeId={b.id} name={b.name} shown={toggle} />}
    </li>
  );
}
