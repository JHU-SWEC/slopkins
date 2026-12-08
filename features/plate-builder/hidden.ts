// Dishes you've hidden from "Build me a plate" (by Nutrislice food id, which
// stays the same across days). Only the builder skips them; menus still show
// them. Kept in this browser, not your account.
const STORAGE_KEY = "slopkins:plate-builder-hidden";

export function loadHiddenDishes(): Set<number> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id): id is number => Number.isInteger(id)) : []);
  } catch {
    return new Set();
  }
}

function save(ids: Set<number>) {
  try {
    if (ids.size === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}

export function hideDish(id: number) {
  const ids = loadHiddenDishes();
  ids.add(id);
  save(ids);
  return ids;
}

export function unhideAllDishes() {
  save(new Set());
}
