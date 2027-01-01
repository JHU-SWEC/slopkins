// A meal picked on a hall's menu but not saved yet. Nothing is written to the
// database until it's ranked (logAndRankMealAction), so the menu hands it to
// /rank through sessionStorage: it lasts for the tab, survives a refresh, and
// vanishes when the tab closes. What you add on /rank (photo, caption, title,
// tags) is kept in it too, so neither a refresh nor going back to fix the plate
// loses it. Browser only.
import { todayISO } from "@slopkins/core/dates";
import type { HallSlug } from "@slopkins/core/halls";
import type { TaggedPerson } from "@slopkins/core/feed/queries";
import type { MealType, MealWithDishes } from "@slopkins/core/ranking/types";

export type MealScanAttribution = {
  id: string;
  date: string;
  stations: Record<number, string>;
  scope?: { hall: HallSlug; tab: string; items: Record<number, { name: string; station: string }> };
};

export type MealDishSource = { tab: string; station: string; name?: string };
export type MealDishSources = Record<number, MealDishSource | null>;

export type MealDraft = {
  hallSlug: HallSlug;
  menuTypeSlug: string;
  meal: MealType | null;
  /** Nutrislice food ids, in the order picked. */
  foodIds: number[];
  dishSources?: MealDishSources;
  serviceDate?: string;
  /** Dish names for showing the plate while ranking; the server re-reads the real ones. */
  dishNames: string[];
  photoPath: string | null;
  scan?: MealScanAttribution;
  caption: string;
  customTitle?: string;
  tagged?: TaggedPerson[];
  /** ISO timestamp of when it was picked. */
  createdAt: string;
};

const KEY = "slopkins:meal-draft";

const listeners = new Set<() => void>();

/** For useSyncExternalStore: runs `onChange` whenever the draft is saved or cleared. */
export function subscribeToDraft(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

export function saveDraft(draft: MealDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage blocked (private mode): /rank shows "nothing to rank".
  }
  listeners.forEach((listener) => listener());
}

/** Saves what was added on /rank, unless that draft was ranked or replaced in the meantime. */
export function updateDraft(
  createdAt: string,
  changes: Partial<Pick<MealDraft, "photoPath" | "caption" | "customTitle" | "tagged">>,
) {
  const draft = parseDraft(readDraftRaw());
  if (draft?.createdAt === createdAt) saveDraft({ ...draft, ...changes });
}

/** Sends a plate from the menu to /rank (see withAdded). */
export function sendDraft(draft: MealDraft, sentPhoto: string | null) {
  saveDraft(withAdded(draft, parseDraft(readDraftRaw()), sentPhoto));
}

/**
 * A plate sent again, for the same hall, day and meal, keeps what was added to
 * the last one on /rank. `sentPhoto` is the photo the menu sent last time: a
 * different one now is a new pick and wins; the same one may have been removed
 * or changed on /rank.
 */
export function withAdded(draft: MealDraft, last: MealDraft | null, sentPhoto: string | null): MealDraft {
  const samePlate = last !== null && last.hallSlug === draft.hallSlug && last.meal === draft.meal && last.serviceDate === draft.serviceDate;
  if (!samePlate) return draft;
  return {
    ...draft,
    caption: last.caption,
    customTitle: last.customTitle,
    tagged: last.tagged,
    photoPath: draft.photoPath === sentPhoto ? last.photoPath : draft.photoPath,
  };
}

/** The raw stored draft, or null. A string, so it's a stable snapshot for useSyncExternalStore. */
export function readDraftRaw(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseDraft(raw: string | null): MealDraft | null {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as MealDraft;
    return Array.isArray(draft.foodIds) && draft.foodIds.length > 0 ? draft : null;
  } catch {
    return null;
  }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
  listeners.forEach((listener) => listener());
}

/**
 * The draft shaped like a saved meal, so the rank steps and summary can show
 * it. `id` is 0 until it's saved, then the real meal id.
 */
export function draftAsMeal(draft: MealDraft, id = 0): MealWithDishes {
  return {
    id,
    user_id: "",
    hall_slug: draft.hallSlug,
    meal: draft.meal,
    created_at: draft.createdAt,
    eaten_on: draft.serviceDate ?? todayISO(new Date(draft.createdAt)),
    photo_path: draft.photoPath,
    tabs: [...new Set(Object.values(draft.dishSources ?? {}).flatMap((source) => (source ? [source.tab] : [])))],
    dishes: draft.foodIds.map((foodId, index) => ({
      meal_id: id,
      dish_id: foodId,
      rank_status: "pending",
      dish: {
        id: foodId,
        name: draft.dishNames[index] ?? "",
        station: null,
        calories: null,
        rankable: true,
        hall_slug: draft.hallSlug,
      },
    })),
  };
}
