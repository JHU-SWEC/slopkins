import type { ReactElement } from "react";
import { ActivityIndicator, FlatList, RefreshControl } from "react-native";
import { messageOf } from "@/lib/api";
import { loadMore, usePosts } from "@/lib/posts";
import { useColors } from "@/lib/theme";
import { useRefresh } from "@/lib/use-refresh";
import { Button, Divider, Loading, LoadError } from "../ui";
import { Post } from "./post";

/** Posts that load as you scroll, with pull to refresh. */
export function PostList({ target, header, empty, also = [] }: {
  target: string | "feed";
  header?: ReactElement;
  /** What to say when there are none. */
  empty: ReactElement;
  /** More queries to reload on a pull, for what's in the header. */
  also?: { refetch: () => Promise<unknown> }[];
}) {
  const colors = useColors();
  const list = usePosts(target);
  const { refreshing, refresh } = useRefresh(list, ...also);
  const posts = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <FlatList
      data={posts}
      keyExtractor={(post) => String(post.id)}
      renderItem={({ item }) => <Post post={item} now={list.dataUpdatedAt} />}
      ItemSeparatorComponent={Divider}
      ListHeaderComponent={header}
      ListEmptyComponent={list.isPending ? <Loading />
        : list.isError ? <LoadError message={messageOf(list.error, "Couldn't load posts.")} onRetry={() => void list.refetch()} />
        : empty}
      ListFooterComponent={posts.length === 0 ? undefined
        : list.isFetchNextPageError ? <LoadMoreAgain onPress={() => loadMore(list)} />
        : list.isFetchingNextPage ? <ActivityIndicator color={colors.gray500} style={{ padding: 24 }} /> : undefined}
      onEndReached={() => list.hasNextPage && !list.isError && loadMore(list)}
      onEndReachedThreshold={1}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      // New posts that arrive while you're reading don't push the page down.
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
    />
  );
}

function LoadMoreAgain({ onPress }: { onPress: () => void }) {
  return <Button label="Couldn't load more. Try again" variant="ghost" onPress={onPress} />;
}
