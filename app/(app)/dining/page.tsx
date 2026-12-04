import { connection } from "next/server";
import { Suspense } from "react";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { getHallSummaries, type HallSummary } from "@/features/dining/hall-summaries";
import Link from "next/link";
import { BaseMapSvg } from "@/features/dining/map/base-map-svg";
import { CampusMap, HallMarkers } from "@/features/dining/map/campus-map";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { bandOf, formatScore } from "@/features/ranking/score";
import { halls } from "@/lib/halls";

// Menus opens here: the campus map with every hall on it, and the same halls
// in a list under it. Pick a hall to see its menu and log a plate.
export default function DiningOverview() {
  return (
    // Wide screens get Today's menu beside it, from the app layout (PageRail).
    <>
      {/* The campus draws right away, outside Suspense so it's sent once; the halls' scores and friends stream in. */}
      <CampusMap base={<BaseMapSvg />}>
        <Suspense fallback={<HallMarkers summaries={null} />}>
          <MapHalls />
        </Suspense>
      </CampusMap>
      {/* Right under the map, so its numbers are explained where you see them. */}
      <p className="mt-2 text-xs text-gray-400">Each hall&apos;s number is its top-rated dish right now, out of 10.</p>
      <Suspense fallback={<HallList summaries={null} />}>
        <Halls />
      </Suspense>
    </>
  );
}

async function MapHalls() {
  // Outside the catch: connection() defers this to request time by throwing during prerendering.
  await connection();
  const summaries = await getHallSummaries().catch(() => null);
  return <HallMarkers summaries={summaries} />;
}

async function Halls() {
  // Outside the catch: connection() defers this to request time by throwing during prerendering.
  await connection();
  const summaries = await getHallSummaries().catch(() => null);
  return <HallList summaries={summaries} />;
}

/** Each hall in a row: how it's doing right now. Names show at once; the rest streams in. */
function HallList({ summaries }: { summaries: HallSummary[] | null }) {
  const bySlug = new Map(summaries?.map((s) => [s.slug, s]));
  return (
    <>
      <ul className="mt-2">
        {halls.map((hall) => {
          const summary = bySlug.get(hall.slug);
          const friends = summary?.open ? summary.friends.slice(0, 3) : [];
          return (
            <li key={hall.slug} className="border-b border-gray-200/80">
              <Link
                href={`/dining/${hall.slug}`}
                className="flex items-center gap-3 py-4 transition-colors hover:bg-gray-50 md:-mx-3 md:px-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[1.12rem] leading-[1.1]">{hall.name}</span>
                  {/* Only when it isn't serving: "Serving lunch" on every open hall says nothing. */}
                  {summary && !summary.open && (
                    <span className="mt-1 block truncate text-[13px] text-gray-500">{summary.status}</span>
                  )}
                  {/* Phones: what's good there. Wide screens have Today's menu beside the list. */}
                  {summary?.open && summary.topDishes.length > 0 && (
                    <span className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-gray-500 text-pretty xl:hidden">
                      Top-rated: <span className="text-foreground">{summary.topDishes.join(", ")}</span>
                    </span>
                  )}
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
                <span
                  className={`min-w-7 shrink-0 text-right text-[14.5px] font-medium tabular-nums ${
                    summary?.score == null ? "text-gray-400" : !summary.open ? "text-gray-500" : SENTIMENT_STYLES[bandOf(summary.score)].number
                  }`}
                >
                  {summary?.score == null ? "–" : formatScore(summary.score)}
                </span>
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
