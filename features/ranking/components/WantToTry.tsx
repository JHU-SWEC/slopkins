import { shownName } from "@/features/auth-social/profile/shared";
import { getHall } from "@/lib/halls";
import type { SavedPlate, WantToTryItem } from "../types";
import { EmptyState } from "@/lib/ui";
import { LIST_BOX, ListCount, ListRow, PlateThumb, RowText, plateNameFrom } from "./list-row";
import { RemoveSavedPlate, RemoveWantToTry } from "./want-to-try-buttons";

/**
 * Someone's saved plates and dishes, newest first, in the same rows as the
 * Rankings tab: plates (whole meals saved from friends' posts) with their
 * photo and name as the post showed them, opening that post; then dishes
 * (bookmarked on a menu). Public on every profile;
 * `isOwner` adds the remove buttons and changes the empty state.
 */
export default function WantToTry({
  items,
  plates = [],
  isOwner,
}: {
  items: WantToTryItem[];
  plates?: SavedPlate[];
  isOwner: boolean;
}) {
  if (items.length === 0 && plates.length === 0) {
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
      {plates.length > 0 && (
        <section>
          <div className="mb-3">
            <ListCount count={plates.length} one="plate" many="plates" />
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
                {isOwner && <RemoveSavedPlate plateId={plate.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <section>
          <div className="mb-3">
            <ListCount count={items.length} one="dish" many="dishes" />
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
                {isOwner && <RemoveWantToTry dishId={dish.id} name={dish.name} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** "FFC · Lunch", like a ranked plate's detail line. */
function mealTitle(plate: SavedPlate): string {
  const hall = plate.hall?.name ?? "A dining hall";
  return plate.meal ? `${hall} · ${plate.meal[0].toUpperCase()}${plate.meal.slice(1)}` : hall;
}
