import { ActivityIndicator } from "react-native";
import { loadMore, type PagedList } from "@/lib/pages";
import { useColors } from "@/lib/theme";
import { Button } from "./ui";

/** The foot of a list that loads as you scroll: a spinner, or a way to try again. */
export function ListEnd({ list }: { list: PagedList }) {
  const colors = useColors();
  if (list.isFetchNextPageError) return <Button label="Couldn't load more. Try again" variant="ghost" onPress={() => loadMore(list)} />;
  return list.isFetchingNextPage ? <ActivityIndicator color={colors.gray500} style={{ padding: 24 }} /> : null;
}
