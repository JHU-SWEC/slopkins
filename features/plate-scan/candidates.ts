// Turns a tab's menu into what the scanner can suggest: dish candidates
// (merged by name, condiments dropped) plus one candidate per build-your-own
// station, grouped so lookalikes (five burgers) don't fill every chip.
// Imports no vectors: callers pass them in, so the menu page can use
// dishCandidates without bundling any.
import type { MenuDish } from "@/lib/menu-parse";
import { isComposite, isCondiment, normalizeName, SKIP_STATIONS, type Meal } from "./names";

export type DishCandidate = {
  kind: "dish";
  key: string; // normalizeName(label)
  ids: number[];
  label: string;
  isMain: boolean;
};

export type StationCandidate = {
  kind: "station";
  key: string; // the station name
  station: string;
  ids: number[]; // every item at the station
  label: string;
  isMain: true;
};

export type Candidate = DishCandidate | StationCandidate;
export type Member = (DishCandidate | (StationCandidate & { itemVectors?: Float32Array[] })) & { vector: Float32Array };
/** Lookalike candidates; a station is always a group of one. */
export type Group = Member[];

/** Filter before grouping, since looking up an ID alone loses conflicting names. */
export function unambiguousDishes<T extends Pick<MenuDish, "id" | "name">>(dishes: T[], observedConflicts: readonly number[]) {
  const blocked = new Set(observedConflicts);
  const names = new Map<number, string>();
  for (const dish of dishes) {
    const previous = names.get(dish.id);
    if (previous !== undefined && previous !== dish.name) blocked.add(dish.id);
    names.set(dish.id, dish.name);
  }
  return dishes.filter((dish) => !blocked.has(dish.id));
}

/** Dish candidates only (no stations, no vectors). Empty means Scan plate is hidden. */
export function dishCandidates(dishes: Pick<MenuDish, "id" | "name" | "station" | "isMain">[], meal: Meal | null): DishCandidate[] {
  const byKey = new Map<string, DishCandidate>();
  for (const dish of dishes) {
    if ((meal !== null && (SKIP_STATIONS.has(dish.station) || isComposite(dish.station, meal))) || isCondiment(dish.name)) continue;
    const key = normalizeName(dish.name);
    const found = byKey.get(key);
    if (found) {
      if (!found.ids.includes(dish.id)) found.ids.push(dish.id);
      found.isMain ||= dish.isMain;
    } else {
      byKey.set(key, { kind: "dish", key, ids: [dish.id], label: dish.name, isMain: dish.isMain });
    }
  }
  return [...byKey.values()];
}

/** One candidate per build-your-own station on the tab, in menu order. */
export function stationCandidates(dishes: Pick<MenuDish, "id" | "station">[], meal: Meal): StationCandidate[] {
  const byStation = new Map<string, StationCandidate>();
  for (const dish of dishes) {
    if (!isComposite(dish.station, meal)) continue;
    const found = byStation.get(dish.station);
    if (found) found.ids.push(dish.id);
    else
      byStation.set(dish.station, {
        kind: "station",
        key: dish.station,
        station: dish.station,
        ids: [dish.id],
        label: dish.station,
        isMain: true,
      });
  }
  return [...byStation.values()];
}

/** Keep visible station ingredients that the top-level condiment rule excludes. */
export function isStationItem(name: string) {
  return !/\b(dressing|sauce|syrup|ketchup|mayonnaise|mustard)\b/i.test(name);
}

const NATURE_BAR = "Nature Bar";

export function isNatureBarItem(dish: Pick<MenuDish, "name" | "station">) {
  return dish.station === NATURE_BAR && isStationItem(dish.name);
}

export function stationItems(dishes: Pick<MenuDish, "id" | "name" | "station">[], station: string, embeddings: ReadonlyMap<number, Float32Array>): Group[] {
  const candidates = new Map<string, DishCandidate>();
  for (const dish of dishes) {
    if (dish.station !== station || !isStationItem(dish.name)) continue;
    const key = normalizeName(dish.name);
    const existing = candidates.get(key);
    if (!existing) {
      candidates.set(key, { kind: "dish", key, label: dish.name, ids: [dish.id], isMain: false });
    } else if (!existing.ids.includes(dish.id)) {
      existing.ids.push(dish.id);
    }
  }

  const groups: Group[] = [];
  for (const candidate of candidates.values()) {
    const id = candidate.ids.find((id) => embeddings.has(id));
    if (id !== undefined) groups.push([{ ...candidate, vector: embeddings.get(id)! }]);
  }
  return groups;
}

export type BuildOptions = { groupCos: number };
export const DEFAULT_GROUP_COS = 0.9;

/**
 * Candidates with vectors, grouped. Dishes without a stored embedding (added
 * since the last job run) and stations without prompt vectors are left out.
 */
export function buildCandidates(
  dishes: Pick<MenuDish, "id" | "name" | "station" | "isMain">[],
  meal: Meal | null,
  embeddings: ReadonlyMap<number, Float32Array>,
  stations: Readonly<Record<string, Float32Array>>,
  { groupCos }: BuildOptions = { groupCos: DEFAULT_GROUP_COS },
): Group[] {
  const dishMembers: Member[] = [];
  for (const candidate of dishCandidates(meal === null ? dishes.filter(({ id }) => embeddings.has(id)) : dishes, meal)) {
    const id = candidate.ids.find((i) => embeddings.has(i));
    if (id !== undefined) dishMembers.push({ ...candidate, ...(meal === null ? { ids: [id] } : {}), vector: embeddings.get(id)! });
  }
  const stationGroups: Group[] = [];
  for (const candidate of meal === null ? [] : stationCandidates(dishes, meal)) {
    const vector = stations[candidate.station];
    if (!vector) continue;
    const itemVectors = candidate.station === NATURE_BAR
      ? stationItems(dishes, candidate.station, embeddings).map(([item]) => item.vector)
      : undefined;
    stationGroups.push([{ ...candidate, vector, itemVectors }]);
  }
  return [...stationGroups, ...groupLookalikes(dishMembers, groupCos)];
}

// Connected groups of dishes whose vectors are closer than groupCos.
function groupLookalikes(members: Member[], groupCos: number): Group[] {
  // Protein and shape can change the wording without making sausage variants
  // distinct visual guesses. Exclude dishes like sausage pizza and sandwiches.
  const sausages = members.map(({ key }) => /\bsausages?(?: (?:links?|patt(?:y|ies)))?$/.test(key));
  const parent = members.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      if (
        (sausages[i] && sausages[j]) ||
        dot(members[i].vector, members[j].vector) > groupCos
      ) parent[root(i)] = root(j);
    }
  }
  const groups = new Map<number, Group>();
  members.forEach((member, i) => {
    const r = root(i);
    groups.set(r, [...(groups.get(r) ?? []), member]);
  });
  return [...groups.values()];
}

export function dot(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
