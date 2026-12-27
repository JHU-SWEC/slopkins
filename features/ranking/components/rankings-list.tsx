"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import { mealDate, mealTitle } from "@slopkins/core/ranking/format";
import type { RankedPlate } from "@slopkins/core/ranking/types";
import type { RankingOrder, RankingPage } from "@slopkins/core/ranking/pages";
import { EmptyState } from "@/lib/ui";
import { LIST_BOX, ListCount, ListRow, PlateThumb, RowText, plateNameFrom } from "./list-row";
import { SerifScore } from "./serif-score";

const plateKey = (plate: RankedPlate) => plate.meal_id;

/**
 * The profile's Rankings tab: every ranked plate as one numbered list, like
 * Beli's, with a Best | Worst switch. A plate's number is always its spot on
 * the list (#1 = best), whichever way it's shown. Activity is the separate tab
 * for posts in time order.
 *
 * The server keeps global best-first ranks in either display order.
 */
export function RankingsList({ initial, isOwner, order, endpoint, switchHref }: {
  initial: RankingPage; isOwner: boolean; order: RankingOrder; endpoint: string; switchHref: string;
}) {
  const router = useRouter();
  const list = usePagedList({ initial, url: endpoint, itemKey: plateKey });

  if (list.items.length === 0) {
    return isOwner ? (
      <EmptyState action={{ label: "Log a meal", href: "/dining" }}>Plates you rank will show up here, best first.</EmptyState>
    ) : (
      <EmptyState>No plates ranked yet.</EmptyState>
    );
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <ListCount count={initial.total} one="plate" many="plates" />
        {/* A quiet text sort, like Letterboxd's or Spotify's: tap to flip the order. */}
        {initial.total > 1 && (
          <Link
            href={switchHref}
            scroll={false}
            prefetch={false}
            aria-label={`Showing ${order === "best" ? "best" : "worst"} first. Show ${order === "best" ? "worst" : "best"} first`}
            className="-mr-1 flex items-center gap-1.5 rounded-md px-1 py-1 text-sm text-gray-500 transition hover:text-gray-800"
          >
            <span>
              <span className="text-gray-700">{order === "best" ? "Best" : "Worst"}</span> first
            </span>
            {/* Up/down arrows; the one pointing the current way is darker. */}
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5" className={order === "worst" ? "text-gray-800" : "text-gray-300"} />
              <path d="M11 3v10M8.5 10.5 11 13l2.5-2.5" className={order === "best" ? "text-gray-800" : "text-gray-300"} />
            </svg>
          </Link>
        )}
      </div>
      {/* One list; each row opens the plate's post, like a Notifications row. */}
      <ol className={LIST_BOX}>
        {list.items.map((plate) => (
          <li
            key={plate.meal_id}
            // The guided tour points at your #1 plate.
            data-tour={isOwner && plate.rank === 1 ? "my-list" : undefined}
            className="flex"
          >
            <ListRow href={`/post/${plate.meal_id}`}>
              {/* A quiet number; the plate's name and score carry the row. */}
              <span className="w-5 shrink-0 text-[13px] tabular-nums text-gray-400">{plate.rank}</span>
              <PlateThumb photoPath={plate.photo_path} />
              <RowText
                title={plateNameFrom(plate.dish_names.map((name) => ({ name })), plate.meal)}
                detail={`${mealTitle(plate)} · ${mealDate(plate.created_at)}`}
              />
              <SerifScore score={plate.score} sentiment={plate.sentiment} className="text-[1.06rem]" />
            </ListRow>
          </li>
        ))}
      </ol>
      <PageControls list={list} reload={() => { list.reset(initial); router.refresh(); }} />
    </>
  );
}
