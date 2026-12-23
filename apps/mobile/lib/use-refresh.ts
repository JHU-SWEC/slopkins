import { useState } from "react";

/** Pull to refresh: the spinner shows only for a pull, not for reloads in the background. */
export function useRefresh(...queries: { refetch: () => Promise<unknown> }[]) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    void Promise.allSettled(queries.map((query) => query.refetch())).then(() => setRefreshing(false));
  };
  return { refreshing, refresh };
}
