import Link from "next/link";
import { EmptyState } from "@/lib/ui";
import type { FavoriteDish } from "../favorites";
import { LIST_BOX, LIST_ROW, ListCount } from "./list-row";
import { RemoveFavorite } from "./want-to-try-buttons";

/**
 * Your favorite dishes (hearted on menus), in the same rows as the other
 * profile lists. Ones on today's menu come first and say where; you get a
 * notification about those. Private, so only on your own profile.
 */
export default function Favorites({ favorites }: { favorites: FavoriteDish[] }) {
  if (favorites.length === 0) {
    return (
      <EmptyState action={{ label: "Browse menus", href: "/dining" }}>
        Tap the heart on a dish to favorite it. You&apos;ll get a notification when it&apos;s on the menu.
      </EmptyState>
    );
  }

  // On today's menu first; otherwise newest first, as they come.
  const sorted = [...favorites].sort((a, b) => Number(b.today.length > 0) - Number(a.today.length > 0));

  return (
    <section>
      <div className="mb-3">
        <ListCount count={favorites.length} one="favorite" many="favorites" />
      </div>
      <ul className={LIST_BOX}>
        {sorted.map((favorite) => (
          <li key={favorite.dishId} className={LIST_ROW}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{favorite.name}</span>
              <span className="block truncate text-sm text-gray-500">
                {favorite.today.length === 0 ? (
                  "Not on today's menu"
                ) : (
                  <>
                    Today at{" "}
                    {favorite.today.map((place, i) => (
                      <span key={place.hall.slug}>
                        {i > 0 && ", "}
                        <Link href={`/dining/${place.hall.slug}`} className="font-medium text-brand hover:underline">
                          {place.hall.name}
                        </Link>{" "}
                        ({place.labels.join(", ")})
                      </span>
                    ))}
                  </>
                )}
              </span>
            </span>
            <RemoveFavorite dishId={favorite.dishId} name={favorite.name} />
          </li>
        ))}
      </ul>
    </section>
  );
}
