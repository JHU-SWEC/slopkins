// Putting a dish on a list (or taking it off) shows at once, then goes to the
// server. People tap again before the first one is done, so the writes go in
// the order they were tapped, and a failure undoes only its own dish.
import { hashKey, type MutationOptions, type QueryClient, type QueryKey } from "@tanstack/react-query";

type Toggle = { foodId: number; on: boolean };

/** Which tap of each dish on each list came last, across every screen. */
const latest = new Map<string, number>();
let taps = 0;

/** `key` is the cached list of food ids the writes change; `after` what else to load again once they're done. */
export function toggleOptions<Input extends Toggle>(
  queries: QueryClient,
  key: QueryKey,
  write: (input: Input) => Promise<unknown>,
  { after = [], onFail }: { after?: QueryKey[]; onFail?: (error: unknown) => void } = {},
) {
  const name = hashKey(key);
  const set = (foodId: number, on: boolean) => queries.setQueryData<number[]>(key, (ids = []) =>
    on ? [...new Set([...ids, foodId])] : ids.filter((id) => id !== foodId));

  return {
    mutationKey: key,
    // One at a time per list: on then off ends off, whichever answer is quicker.
    scope: { id: name },
    mutationFn: write,
    onMutate: async (input) => {
      const tap = ++taps;
      latest.set(`${name}:${input.foodId}`, tap);
      await queries.cancelQueries({ queryKey: key, exact: true });
      set(input.foodId, input.on);
      return { tap };
    },
    onError: (error, input, context) => {
      // Not the whole list: other dishes changed meanwhile stay changed. And not
      // this one either if it's been tapped again since.
      if (context && latest.get(`${name}:${input.foodId}`) === context.tap) set(input.foodId, !input.on);
      onFail?.(error);
    },
    onSettled: () => {
      // Loading the list while other taps are on their way would undo them on screen.
      if (queries.isMutating({ mutationKey: key }) > 1) return;
      for (const queryKey of [key, ...after]) void queries.invalidateQueries({ queryKey });
    },
  } satisfies MutationOptions<unknown, unknown, Input, { tap: number }>;
}
