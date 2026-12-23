import type { ApiDish, ApiHalls, ApiMenus, ApiSaveDish } from "@slopkins/core/api/types";
import { getFriendsByHall } from "@slopkins/core/dining/friends";
import { getMyRawMeatReports, getRawMeatAlerts, undoRawMeatReport, type RawMeatAlert } from "@slopkins/core/dining/raw-meat";
import type { HallSlug } from "@slopkins/core/halls";
import { removeFromList, type DishList } from "@slopkins/core/ranking/dish-lists";
import { getDishScoresByFoodId, getFavoriteFoodIds, getWantToTryFoodIds } from "@slopkins/core/ranking/queries";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { tell } from "./alerts";
import { api, ApiError, messageOf } from "./api";
import { tap } from "./haptics";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

/** Menus change a few times a day at most. */
const MENU_FRESH = 10 * 60_000;

export const useHalls = () => useQuery({ queryKey: ["halls"], queryFn: () => api<ApiHalls>("/halls"), staleTime: 60_000 });

/** A hall's menus for a day. Keyed by who's asking: nutrition is only sent when you're signed in. */
export function useMenus(slug: HallSlug, date: string) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["menus", slug, date, viewer],
    queryFn: () => api<ApiMenus>(`/halls/${slug}/menus?date=${date}`),
    staleTime: MENU_FRESH,
  });
}

export function useDishScores(slug: HallSlug, date: string, menus: ApiMenus | undefined) {
  return useQuery({
    queryKey: ["dish-scores", slug, date],
    queryFn: () => getDishScoresByFoodId(supabase, menus!.tabs.flatMap((tab) => tab.dishes.map((dish) => dish.id))),
    enabled: menus !== undefined,
  });
}

/** Ingredients, fetched when a dish is opened. */
export function useDishDetails(slug: HallSlug, date: string, foodId: number) {
  return useQuery({
    queryKey: ["dish", slug, date, foodId],
    queryFn: () => api<ApiDish>(`/halls/${slug}/dishes/${encodeURIComponent(foodId)}?date=${date}`),
    staleTime: Infinity,
  });
}

/** The people you follow who ate at each hall today. */
export function useFriendsByHall() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["friends-by-hall", viewer],
    queryFn: () => getFriendsByHall(supabase, viewer!),
    enabled: viewer !== null,
  });
}

const alertsKey = (date: string) => ["raw-meat", date];
const myReportsKey = (slug: string, date: string) => ["raw-meat", date, slug, "mine"];

/** Every hall's raw meat reports on a day. */
export const useRawMeatAlerts = (date: string, enabled = true) =>
  useQuery({ queryKey: alertsKey(date), queryFn: () => getRawMeatAlerts(supabase, date), enabled });

/** The dishes you reported yourself today. */
export function useMyRawMeatReports(slug: HallSlug, today: string) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: myReportsKey(slug, today),
    queryFn: () => getMyRawMeatReports(supabase, viewer!, slug, today),
    enabled: viewer !== null,
  });
}

const listKey = (list: DishList) => ["dish-list", list];

/** The food ids on your Want to try or Favorites list. */
export function useDishList(list: DishList) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: listKey(list),
    queryFn: () => (list === "favorites" ? getFavoriteFoodIds : getWantToTryFoodIds)(supabase, viewer!),
    enabled: viewer !== null,
  });
}

/**
 * A change that shows at once and goes back if it fails. `key` is the list of
 * food ids it changes.
 */
function useFoodIdToggle<Input extends { foodId: number; on: boolean }>(
  key: (input: Input) => QueryKey,
  write: (input: Input) => Promise<unknown>,
  after: (input: Input) => QueryKey[],
) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: write,
    onMutate: async (input) => {
      tap();
      await queries.cancelQueries({ queryKey: key(input), exact: true });
      const before = queries.getQueryData<number[]>(key(input));
      queries.setQueryData<number[]>(key(input), (ids = []) =>
        input.on ? [...new Set([...ids, input.foodId])] : ids.filter((id) => id !== input.foodId));
      return { before };
    },
    onError: (error, input, context) => {
      queries.setQueryData(key(input), context?.before);
      tell("That didn't work", messageOf(error));
    },
    onSettled: (_data, _error, input) => {
      for (const queryKey of after(input)) void queries.invalidateQueries({ queryKey });
    },
  });
}

/** Puts a dish on a list or takes it off. */
export function useToggleDishList(list: DishList, menu: { hallSlug: HallSlug; menuTypeSlug: string; date: string }) {
  const viewer = useViewerId();
  return useFoodIdToggle(
    () => listKey(list),
    async ({ foodId, on }: { foodId: number; on: boolean }) => {
      if (on) await api("/saved-dishes", { method: "POST", body: { list, ...menu, foodId } satisfies ApiSaveDish });
      else if (!(await removeFromList(supabase, viewer!, list, foodId))) {
        throw new ApiError("failed", "Couldn't remove that. Please try again.");
      }
    },
    () => [listKey(list), ["profile"]],
  );
}

/** Reports a dish on today's menu as raw, or takes your report back. */
export function useToggleRawMeat(menu: { hallSlug: HallSlug; menuTypeSlug: string }, today: string) {
  const viewer = useViewerId();
  return useFoodIdToggle(
    () => myReportsKey(menu.hallSlug, today),
    async ({ foodId, on }: { foodId: number; on: boolean }) => {
      if (on) return api("/raw-meat-reports", { method: "POST", body: { ...menu, foodId } });
      const { error } = await undoRawMeatReport(supabase, viewer!, menu.hallSlug, foodId);
      if (error) throw new ApiError("failed", error);
    },
    () => [alertsKey(today)],
  );
}

/** Reports per food id at one hall. */
export function rawMeatCounts(alerts: RawMeatAlert[]) {
  const counts = new Map<number, number>();
  for (const alert of alerts) counts.set(alert.foodId, (counts.get(alert.foodId) ?? 0) + alert.reportCount);
  return counts;
}
