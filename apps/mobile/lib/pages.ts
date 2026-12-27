// Lists read a page at a time with a cursor.
import { PaginationError, type Page } from "@slopkins/core/pagination";
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";

export function usePages<P extends Page<unknown>>(
  queryKey: QueryKey, load: (cursor?: string) => Promise<P>, { enabled = true, staleTime }: { enabled?: boolean; staleTime?: number } = {},
) {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    ...(staleTime !== undefined && { staleTime }),
  });
}

export type PagedList = Pick<ReturnType<typeof usePages>,
  "error" | "isError" | "isPending" | "isFetching" | "isFetchingNextPage" | "isFetchNextPageError" | "hasNextPage"> & {
  fetchNextPage: () => Promise<unknown>; refetch: () => Promise<unknown>;
};

/** Loads the next page, or starts over if the list changed since the first. */
export function loadMore(list: PagedList) {
  if (list.isFetching) return;
  void (list.error instanceof PaginationError ? list.refetch() : list.fetchNextPage());
}
