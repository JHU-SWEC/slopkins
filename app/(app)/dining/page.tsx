import { connection } from "next/server";
import { Suspense } from "react";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { getHallSummaries, type HallSummary } from "@/features/dining/hall-summaries";
import Link from "next/link";
import { BaseMapSvg } from "@/features/dining/map/base-map-svg";
import { CampusMap, HallMarkers } from "@/features/dining/map/campus-map";
import { DraftBanner } from "@/features/ranking/components/draft-banner";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { bandOf, formatScore } from "@slopkins/core/ranking/score";
import { halls } from "@slopkins/core/halls";
import { todayISO } from "@slopkins/core/dates";
import { createClient } from "@/lib/supabase/server";
import { RawMeatAlerts } from "@/features/dining/raw-meat/alert-list";
import { getRawMeatAlerts } from "@slopkins/core/dining/raw-meat";

// Menus opens here: the campus map with every hall on it, and the same halls
// in a list under it, each with its top-rated dish and score. Pick a hall to
// see its menu and log a plate.
export default function DiningOverview() {
  return (
    <>
      {/* Today's raw meat alerts from every hall; nothing shows when there are none. */}
      <Suspense>
        <TodaysRawMeat />
      </Suspense>
      <DraftBanner className="mb-4 mt-9 md:mt-0" />
      <Suspense fallback={<HallChoices summaries={null} ready={false} />}>
        <Halls />
      </Suspense>
    </>
  );
}

async function TodaysRawMeat() {
  await connection();
  const alerts = await createClient()
    .then((supabase) => getRawMeatAlerts(supabase, todayISO()))
    .catch(() => []);
  return (
    <div className="mb-4">
      <RawMeatAlerts alerts={alerts} title="Raw meat reported today" showHall />
    </div>
  );
}

async function Halls() {
  // Outside the catch: connection() defers this to request time by throwing during prerendering.
  await connection();
  const summaries = await getHallSummaries().catch(() => null);
  return <HallChoices summaries={summaries} ready />;
}

function HallChoices({ summaries, ready }: { summaries: HallSummary[] | null; ready: boolean }) {
  return (
    <div data-hall-choices-ready={ready ? "" : undefined} className="pb-28">
      <CampusMap base={<BaseMapSvg />}>
        <HallMarkers summaries={summaries} />
      </CampusMap>
      <p className="mt-2 text-xs text-gray-400">Each hall&apos;s number is its top-rated dish right now, out of 10.</p>
      <HallList summaries={summaries} ready={ready} />
    </div>
  );
}

/**
 * Each hall in a row: how it's doing right now. Names show at once; the rest
 * streams in. Every row is two lines from the start, and the second never
 * wraps, so nothing moves under your finger when it arrives.
 */
function HallList({ summaries, ready }: { summaries: HallSummary[] | null; ready: boolean }) {
  const bySlug = new Map(summaries?.map((s) => [s.slug, s]));
  return (
    <>
      <ul className="mt-2">
        {halls.map((hall) => {
          const summary = bySlug.get(hall.slug);
          const friends = summary?.open ? summary.friends.slice(0, 3) : [];
          return (
            <li key={hall.slug} data-meal-guide-choice="hall" className="border-b border-gray-200/80">
              <Link
                href={`/dining/${hall.slug}`}
                className="flex items-center gap-3 px-3 py-4 transition-colors hover:bg-gray-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[1.12rem] leading-[1.1]">{hall.name}</span>
                  {/* Its best dish beside its score, so the number explains itself. The status
                      only when closed or with no dish to name: "Serving lunch" on every open hall says nothing. */}
                  <span className="mt-1 flex h-[1.125rem] items-center gap-1 whitespace-nowrap text-[13px] leading-none text-gray-500">
                    {!summaries && !ready && <span aria-hidden="true" className="h-2.5 w-44 animate-pulse rounded-full bg-gray-100" />}
                    {summary && (!summary.open || !summary.topDish) && <span className="shrink-0">{summary.status}</span>}
                    {summary?.topDish && (
                      <>
                        {!summary.open && <span aria-hidden="true">·</span>}
                        <span className={`truncate leading-[1.125rem] ${summary.open ? "text-foreground" : ""}`}>{summary.topDish}</span>
                        <span
                          className={`shrink-0 font-medium tabular-nums ${summary.open ? SENTIMENT_STYLES[bandOf(summary.score!)].number : ""}`}
                        >
                          {formatScore(summary.score!)}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                {friends.length > 0 && (
                  <span className="flex" aria-label={`${friends.length} of your friends ate here today`}>
                    {friends.map((friend, i) => (
                      <span key={friend.id} className={`rounded-full ring-2 ring-background ${i ? "-ml-1.5" : ""}`}>
                        <Avatar src={friend.avatar} name={friend.name} size={20} />
                      </span>
                    ))}
                  </span>
                )}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4 shrink-0 text-gray-400">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
