// Plates being put together, not saved anywhere but this phone until they're
// ranked. One per hall, day and meal, so looking at dinner keeps lunch's picks.
// They last through the app being closed, until their day can't be logged anymore.
import { canLogOn } from "@slopkins/core/dates";
import type { HallSlug } from "@slopkins/core/halls";
import type { MenuDish, MenuTab } from "@slopkins/core/menu-types";
import type { TaggedPerson } from "@slopkins/core/feed/queries";
import type { MealType } from "@slopkins/core/ranking/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { readSaved, save } from "./saved";
import { useViewerId } from "./session";

export type PlateDish = { id: number; name: string; source: { tab: string; station: string } | null };

export type Plate = {
  /** Sent with every try at saving, so a lost answer can't post it twice. */
  clientId: string;
  hallSlug: HallSlug;
  menuTypeSlug: string;
  /** The menu's day. */
  date: string;
  meal: MealType | null;
  /** In the order they were picked. */
  dishes: PlateDish[];
  title: string;
  caption: string;
  tagged: TaggedPerson[];
  /** Already uploaded. */
  photoPath: string | null;
};

type Plates = Record<string, Plate>;
type Saved = { userId: string; plates: Plates };
const SAVED = "plates";

/** Kitchens and stalls have no meal, so one plate can mix them. */
export function plateKey(hallSlug: HallSlug, date: string, tabs: MenuTab[], tab: MenuTab) {
  return `${hallSlug}/${date}/${tabs.every((t) => t.meal === null) ? "all" : tab.menuTypeSlug}`;
}

export function usePlates() {
  const queries = useQueryClient();
  const viewer = useViewerId();
  const queryKey = ["plates", viewer];
  const { data } = useQuery({
    queryKey,
    queryFn: async (): Promise<Plates> => {
      const saved = await readSaved<Saved>(SAVED);
      if (saved?.userId !== viewer) return {};
      return Object.fromEntries(Object.entries(saved.plates).filter(([, plate]) => canLogOn(plate.date)));
    },
    enabled: viewer !== null,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  /** Changes one plate. Leaving it empty, or returning null, drops it. */
  function change(key: string, edit: (plate: Plate | undefined) => Plate | null) {
    const plates = queries.getQueryData<Plates>(queryKey);
    if (!plates || !viewer) return;
    const { [key]: old, ...others } = plates;
    const next = edit(old);
    const all = next && next.dishes.length > 0 ? { ...others, [key]: next } : others;
    queries.setQueryData<Plates>(queryKey, all);
    void save(SAVED, { userId: viewer, plates: all } satisfies Saved);
  }

  return { plates: data, change };
}

export function newPlate(hallSlug: HallSlug, date: string, tab: MenuTab): Plate {
  return {
    clientId: Crypto.randomUUID(), hallSlug, date, menuTypeSlug: tab.menuTypeSlug, meal: tab.meal,
    dishes: [], title: "", caption: "", tagged: [], photoPath: null,
  };
}

/** A dish as it goes on a plate. `station` is only kept when it's certain, for the post's title. */
export function toPlateDish(dish: MenuDish, tab: MenuTab, knownStation: boolean): PlateDish {
  const certain = knownStation || tab.dishes.filter((other) => other.id === dish.id).length === 1;
  return { id: dish.id, name: dish.name, source: certain ? { tab: tab.menuTypeSlug, station: dish.station } : null };
}
