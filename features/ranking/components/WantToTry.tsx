"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import { shownName } from "@slopkins/core/profile/shared";
import { getHall, placeName } from "@slopkins/core/halls";
import type { SavedPlate, WantToTryItem } from "@slopkins/core/ranking/types";
import type { BookmarkPage } from "@slopkins/core/ranking/pages";
import { EmptyState } from "@/lib/ui";
import { LIST_BOX, ListCount, ListRow, PlateThumb, RowText, plateNameFrom } from "./list-row";
import { RemoveSavedPlate, RemoveWantToTry } from "./remove-buttons";

/**
 * Someone's saved plates and dishes, newest first, in the same rows as the
 * Rankings tab: plates (whole meals saved from friends' posts) with their
 * photo and name as the post showed them, opening that post; then dishes
 * (bookmarked on a menu). Public on every profile;
 * `isOwner` adds the remove buttons and changes the empty state.
 */
function WantToTry({
  items,
  plates,
  isOwner,
  totals,
  plateFooter,
  dishFooter,
  onRemove,
}: {
  items: WantToTryItem[];
  plates: SavedPlate[];
  isOwner: boolean;
  totals: { dishes: number; plates: number };
  plateFooter: ReactNode;
  dishFooter: ReactNode;
  onRemove: (kind: "dishes" | "plates", id: number, total?: number) => void;
}) {
  if (items.length === 0 && plates.length === 0 && totals.dishes === 0 && totals.plates === 0) {
    return isOwner ? (
      <EmptyState action={{ label: "Browse menus", href: "/dining" }}>
        Tap the bookmark on a dish or a friend&apos;s post to save it here.
      </EmptyState>
    ) : (
      <EmptyState>No saved dishes yet.</EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      {(plates.length > 0 || totals.plates > 0) && (
        <section>
          <div className="mb-3">
            <ListCount count={totals.plates} one="plate" many="plates" />
          </div>
          <ul className={LIST_BOX}>
            {plates.map((plate) => (
              <li key={plate.id} className="flex items-center">
                <ListRow href={plate.meal_id ? `/post/${plate.meal_id}` : undefined} trailingButton={isOwner}>
                  <PlateThumb photoPath={plate.photo_path} />
                  <RowText
                    title={plateNameFrom(plate.dishes, plate.meal)}
                    detail={[mealTitle(plate), plate.from && `from ${shownName(plate.from)}`].filter(Boolean).join(" · ")}
                  />
                </ListRow>
                {isOwner && <RemoveSavedPlate plateId={plate.id} onRemoved={(total) => onRemove("plates", plate.id, total)} />}
              </li>
            ))}
          </ul>
          {plateFooter}
        </section>
      )}

      {(items.length > 0 || totals.dishes > 0) && (
        <section>
          <div className="mb-3">
            <ListCount count={totals.dishes} one="dish" many="dishes" />
          </div>
          <ul className={LIST_BOX}>
            {items.map(({ dish }) => (
              <li key={dish.id} className="flex items-center">
                <ListRow>
                  <RowText
                    title={dish.name}
                    detail={[dish.hall_slug && getHall(dish.hall_slug)?.name, dish.station].filter(Boolean).join(" · ")}
                  />
                </ListRow>
                {isOwner && <RemoveWantToTry dishId={dish.id} name={dish.name} onRemoved={(total) => onRemove("dishes", dish.id, total)} />}
              </li>
            ))}
          </ul>
          {dishFooter}
        </section>
      )}
    </div>
  );
}

const dishKey = (item: WantToTryItem) => item.dish.id;
const plateKey = (plate: SavedPlate) => plate.id;

export function PaginatedBookmarks({ dishes, plates, endpoint, isOwner }: {
  dishes: BookmarkPage<"dishes">; plates: BookmarkPage<"plates">; endpoint: string; isOwner: boolean;
}) {
  const router = useRouter();
  const [initial, setInitial] = useState({ dishes, plates });
  const [reloadFrom, setReloadFrom] = useState<typeof initial | null>(null);
  const [generation, setGeneration] = useState(0);
  if (reloadFrom && (dishes !== reloadFrom.dishes || plates !== reloadFrom.plates)) {
    setInitial({ dishes, plates });
    setGeneration(generation + 1);
    setReloadFrom(null);
  }
  return <BookmarkTraversal key={generation} {...initial} endpoint={endpoint} isOwner={isOwner}
    latestTotals={{ dishes: dishes.total, plates: plates.total }}
    reload={() => { setReloadFrom({ dishes, plates }); router.refresh(); }} />;
}

function BookmarkTraversal({ dishes, plates, endpoint, isOwner, reload, latestTotals }: {
  dishes: BookmarkPage<"dishes">; plates: BookmarkPage<"plates">; endpoint: string;
  isOwner: boolean; reload: () => void; latestTotals: { dishes: number; plates: number };
}) {
  const dishList = usePagedList({ initial: dishes, url: `${endpoint}?bookmarks=dishes`, itemKey: dishKey });
  const plateList = usePagedList({ initial: plates, url: `${endpoint}?bookmarks=plates`, itemKey: plateKey });
  const [removed, setRemoved] = useState({ dishes: new Set<number>(), plates: new Set<number>() });
  const [confirmed, setConfirmed] = useState<Partial<Record<"dishes" | "plates", { total: number; firstPageTotal: number }>>>({});
  const totalOf = (kind: "dishes" | "plates") => {
    const saved = confirmed[kind];
    return saved && saved.firstPageTotal === latestTotals[kind] ? saved.total : latestTotals[kind];
  };
  return <WantToTry
    items={dishList.items.filter((item) => !removed.dishes.has(dishKey(item)))}
    plates={plateList.items.filter((plate) => !removed.plates.has(plateKey(plate)))}
    isOwner={isOwner}
    totals={{
      dishes: totalOf("dishes"),
      plates: totalOf("plates"),
    }}
    onRemove={(kind, id, total) => {
      setRemoved((current) => ({ ...current, [kind]: new Set([...current[kind], id]) }));
      if (total !== undefined) setConfirmed((current) => ({ ...current, [kind]: { total, firstPageTotal: latestTotals[kind] } }));
    }}
    dishFooter={<PageControls list={dishList} reload={reload} />}
    plateFooter={<PageControls list={plateList} reload={reload} />}
  />;
}

/** "FFC · Lunch", like a ranked plate's detail line. */
function mealTitle(plate: SavedPlate): string {
  const hall = placeName(plate.hall?.slug, plate.tabs, plate.hall?.name ?? "A dining hall");
  return plate.meal ? `${hall} · ${plate.meal[0].toUpperCase()}${plate.meal.slice(1)}` : hall;
}
