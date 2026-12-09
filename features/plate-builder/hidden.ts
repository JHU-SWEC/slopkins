// Dishes you've hidden from "Build me a plate", by Nutrislice food id (the
// same across days) with the name to list them by. Only the builder skips
// them; menus still show them. Kept in this browser, not your account.
const STORAGE_KEY = "slopkins:plate-builder-hidden";

export type HiddenDish = { id: number; name: string };

export function loadHiddenList(): HiddenDish[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((entry): HiddenDish[] => {
      // The first version saved bare ids.
      if (Number.isInteger(entry)) return [{ id: entry, name: "A hidden dish" }];
      if (entry && Number.isInteger(entry.id) && typeof entry.name === "string") return [{ id: entry.id, name: entry.name }];
      return [];
    });
  } catch {
    return [];
  }
}

export function loadHiddenDishes(): Set<number> {
  return new Set(loadHiddenList().map((dish) => dish.id));
}

function save(list: HiddenDish[]) {
  try {
    if (list.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}

/** Hides a dish; returns every hidden id, ready for buildPlates. */
export function hideDish(dish: HiddenDish) {
  const list = loadHiddenList().filter((entry) => entry.id !== dish.id);
  list.push({ id: dish.id, name: dish.name });
  save(list);
  return new Set(list.map((entry) => entry.id));
}

/** Unhides one dish; returns what's still hidden. */
export function unhideDish(id: number) {
  const list = loadHiddenList().filter((entry) => entry.id !== id);
  save(list);
  return list;
}
