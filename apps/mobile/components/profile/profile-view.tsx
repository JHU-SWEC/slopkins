import { plateCount } from "@slopkins/core/dining/queries";
import { plateTitle } from "@slopkins/core/feed/plate-title";
import type { FeedPost } from "@slopkins/core/feed/queries";
import { getHall } from "@slopkins/core/halls";
import type { ProfileTab } from "@slopkins/core/profile/queries";
import { shownName } from "@slopkins/core/profile/shared";
import { mealDate, mealTitle } from "@slopkins/core/ranking/format";
import type { BookmarkKind, RankingOrder } from "@slopkins/core/ranking/pages";
import type { MealType, RankedPlate, SavedPlate, WantToTryItem } from "@slopkins/core/ranking/types";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { messageOf } from "@/lib/api";
import { tick } from "@/lib/haptics";
import { loadMore } from "@/lib/pages";
import { usePosts } from "@/lib/posts";
import { useBookmarks, useEatmap, useProfile, useRankings, useRemoveBookmark } from "@/lib/profile";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useRefresh } from "@/lib/use-refresh";
import { Icon } from "../icon";
import { ListEnd } from "../list-end";
import { PlateRow } from "../plate-row";
import { Post } from "../post/post";
import { Divider, Empty, IconButton, Loading, LoadError, Txt } from "../ui";
import { Eatmap } from "./eatmap";
import { ProfileHeader, type ProfileData } from "./header";
import { ProfilePresets } from "./presets";

const TABS: { id: ProfileTab; label: string }[] = [
  { id: "activity", label: "Activity" }, { id: "rankings", label: "Rankings" }, { id: "want-to-try", label: "Want to Try" },
];

type Row =
  | { kind: "post"; key: string; post: FeedPost }
  | { kind: "count"; key: string; text: string; order?: RankingOrder }
  | { kind: "ranked"; key: string; plate: RankedPlate }
  | { kind: "saved-plate"; key: string; plate: SavedPlate }
  | { kind: "saved-dish"; key: string; item: WantToTryItem };

/** Anyone's profile: the header, then their posts, ranked plates and saved list. */
export function ProfileView({ by }: { by: { id: string } | { username: string } }) {
  const query = useProfile(by);
  if (query.isPending) return <Loading />;
  if (query.data) return <Loaded key={query.data.profile.id} data={query.data} profile={query} />;
  if (query.isError) return <LoadError message={messageOf(query.error, "Couldn't load this profile.")} onRetry={() => void query.refetch()} />;
  return (
    <Empty action="Search people" onAction={() => router.dismissTo("/explore")}>
      {"username" in by ? `There's no one called @${by.username} on Slopkins.` : "Your profile isn't ready yet. Try again in a moment."}
    </Empty>
  );
}

const titleOf = (dishes: { id: number; name: string }[], meal: string | null) => plateTitle(dishes, meal);

function Loaded({ data, profile }: { data: ProfileData; profile: ReturnType<typeof useProfile> }) {
  const { id } = data.profile;
  const viewer = useViewerId();
  const isOwner = viewer === id;
  const [tab, setTab] = useState<ProfileTab>("activity");
  const [order, setOrder] = useState<RankingOrder>("best");
  const posts = usePosts(id, tab === "activity");
  const eatmap = useEatmap(id, tab === "activity");
  const rankings = useRankings(id, order, tab === "rankings");
  const plates = useBookmarks(id, "plates", tab === "want-to-try");
  const dishes = useBookmarks(id, "dishes", tab === "want-to-try");
  // Saved plates come first; the dishes follow once every plate is loaded.
  const list = tab === "activity" ? posts : tab === "rankings" ? rankings : plates.hasNextPage || !plates.data ? plates : dishes;
  const { refreshing, refresh } = useRefresh(profile, ...(tab === "activity" ? [posts, eatmap] : tab === "rankings" ? [rankings] : [plates, dishes]));

  const rows: Row[] = [];
  if (tab === "activity") {
    for (const post of posts.data?.pages.flatMap((page) => page.items) ?? []) rows.push({ kind: "post", key: `post-${post.id}`, post });
  } else if (tab === "rankings") {
    const total = rankings.data?.pages[0].total ?? 0;
    if (total > 0) rows.push({ kind: "count", key: "ranked", text: plateCount(total), order: total > 1 ? order : undefined });
    for (const plate of rankings.data?.pages.flatMap((page) => page.items) ?? []) rows.push({ kind: "ranked", key: `ranked-${plate.meal_id}`, plate });
  } else {
    const savedPlates = plates.data?.pages.flatMap((page) => page.items) ?? [];
    if (savedPlates.length > 0) rows.push({ kind: "count", key: "plates", text: plateCount(plates.data!.pages[0].total) });
    for (const plate of savedPlates) rows.push({ kind: "saved-plate", key: `plate-${plate.id}`, plate });
    const savedDishes = plates.data && !plates.hasNextPage ? dishes.data?.pages.flatMap((page) => page.items) ?? [] : [];
    const total = dishes.data?.pages[0].total ?? 0;
    if (savedDishes.length > 0) rows.push({ kind: "count", key: "dishes", text: total === 1 ? "1 dish" : `${total} dishes` });
    for (const item of savedDishes) rows.push({ kind: "saved-dish", key: `dish-${item.dish.id}`, item });
  }

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      renderItem={({ item: row }) => {
        if (row.kind === "post") return <><Post post={row.post} now={posts.dataUpdatedAt} /><Divider /></>;
        if (row.kind === "count") return <Count text={row.text} order={row.order} onOrder={setOrder} />;
        return <><ListRow row={row} isOwner={isOwner} /><Divider /></>;
      }}
      ListHeaderComponent={
        <>
          <ProfileHeader data={data} isOwner={isOwner} signedIn={viewer !== null} />
          {isOwner && <ProfilePresets />}
          <TabBar tab={tab} onPick={setTab} />
          {tab === "activity" && <Eatmap id={id} />}
        </>
      }
      ListEmptyComponent={list.isPending ? <Loading />
        : list.isError ? <LoadError message={messageOf(list.error, "Couldn't load this list.")} onRetry={() => void list.refetch()} />
        : <NothingYet tab={tab} isOwner={isOwner} />}
      ListFooterComponent={rows.length > 0 ? <ListEnd list={list} /> : undefined}
      onEndReached={() => list.hasNextPage && !list.isError && loadMore(list)}
      onEndReachedThreshold={1}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      contentContainerStyle={{ paddingBottom: 24 }}
    />
  );
}

function TabBar({ tab, onPick }: { tab: ProfileTab; onPick: (tab: ProfileTab) => void }) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: colors.gray200 }]}>
      {TABS.map(({ id, label }) => (
        <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === tab }} onPress={() => { tick(); onPick(id); }}
          style={[styles.tab, { borderColor: id === tab ? colors.accent : "transparent" }]}>
          <Txt size="small" weight="semibold" maxFontSizeMultiplier={1.4} color={id === tab ? "foreground" : "gray500"} style={{ textAlign: "center" }}>{label}</Txt>
        </Pressable>
      ))}
    </View>
  );
}

function Count({ text, order, onOrder }: { text: string; order?: RankingOrder; onOrder: (order: RankingOrder) => void }) {
  const other = order === "best" ? "worst" : "best";
  return (
    <View style={styles.count}>
      <Txt size="small" color="gray500">{text}</Txt>
      {order && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Showing ${order} first. Show ${other} first`} hitSlop={12} onPress={() => { tick(); onOrder(other); }}>
          <Txt size="small" color="gray700">{order === "best" ? "Best first ↓" : "Worst first ↑"}</Txt>
        </Pressable>
      )}
    </View>
  );
}

function ListRow({ row, isOwner }: { row: Extract<Row, { kind: "ranked" | "saved-plate" | "saved-dish" }>; isOwner: boolean }) {
  const remove = useRemoveBookmark();
  if (row.kind === "ranked") {
    const { plate } = row;
    return (
      <PlateRow
        lead={<Txt size="small" color="gray500" style={{ minWidth: 20, fontVariant: ["tabular-nums"] }}>{plate.rank}</Txt>}
        photo={plate.photo_path}
        title={titleOf(plate.dish_names.map((name, id) => ({ id, name })), plate.meal)}
        detail={`${mealTitle(plate)} · ${mealDate(plate.created_at)}`}
        score={plate}
        onPress={() => router.push(`/post/${plate.meal_id}`)}
      />
    );
  }
  const removeButton = (kind: BookmarkKind, id: number, name: string) => isOwner && (
    <Remove name={name} disabled={remove.isPending} onPress={() => remove.mutate({ kind, id })} />
  );
  if (row.kind === "saved-dish") {
    const { dish } = row.item;
    return (
      <PlateRow title={dish.name} detail={[dish.hall_slug && getHall(dish.hall_slug)?.name, dish.station].filter(Boolean).join(" · ")}
        faded={remove.isPending} right={removeButton("dishes", dish.id, dish.name)} />
    );
  }
  const { plate } = row;
  const title = titleOf(plate.dishes, plate.meal);
  const where = mealTitle({ hall_slug: getHall(plate.hall?.slug ?? "")?.slug ?? null, meal: plate.meal as MealType | null, tabs: plate.tabs });
  return (
    <PlateRow
      photo={plate.photo_path}
      title={title}
      detail={[where, plate.from && `from ${shownName(plate.from)}`].filter(Boolean).join(" · ")}
      faded={remove.isPending}
      right={removeButton("plates", plate.id, title)}
      onPress={plate.meal_id ? () => router.push(`/post/${plate.meal_id}`) : undefined}
    />
  );
}

function Remove({ name, disabled, onPress }: { name: string; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <IconButton label={`Remove ${name} from Want to Try`} disabled={disabled} onPress={onPress}>
      <Icon name="close" size={16} color={colors.gray500} />
    </IconButton>
  );
}

function NothingYet({ tab, isOwner }: { tab: ProfileTab; isOwner: boolean }) {
  if (!isOwner) return <Empty>{tab === "activity" ? "No posts yet." : tab === "rankings" ? "No plates ranked yet." : "No saved dishes yet."}</Empty>;
  return (
    <Empty action="See the menus" onAction={() => router.navigate("/dining")}>
      {tab === "activity" ? "Meals you rate show up here."
        : tab === "rankings" ? "Plates you rank will show up here, best first."
        : "Save a dish from a menu, or a friend's plate from their post, to find it here."}
    </Empty>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 46, justifyContent: "center", borderBottomWidth: 2, paddingHorizontal: 4, paddingVertical: 8 },
  count: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
});
