import { postName } from "@slopkins/core/feed/text";
import { timeAgo } from "@slopkins/core/activity/time";
import type { ActivityItem, FavoriteOnMenuItem, PostRef } from "@slopkins/core/activity/types";
import { shownName } from "@slopkins/core/profile/shared";
import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Icon } from "@/components/icon";
import { ListEnd } from "@/components/list-end";
import { FollowButton, openProfile } from "@/components/person-row";
import { Avatar, Empty, Loading, LoadError, Txt } from "@/components/ui";
import { isNew, useFavoritesOnMenu, useMarkSeen, useSocialActivity } from "@/lib/activity";
import { messageOf } from "@/lib/api";
import { loadMore } from "@/lib/pages";
import { photoUrl } from "@/lib/photo";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useRefresh } from "@/lib/use-refresh";

export default function Notifications() {
  const viewer = useViewerId();
  return (
    <>
      <Stack.Screen options={{ title: "Notifications" }} />
      {viewer ? <List /> : (
        <Empty action="Log in" onAction={() => router.push("/sign-in?back=1")}>
          Log in to see who followed you and who liked, commented on or bookmarked your posts.
        </Empty>
      )}
    </>
  );
}

type SocialItem = Exclude<ActivityItem, FavoriteOnMenuItem>;
const KINDS = ["follow", "comment", "reply", "mention", "tag", "save", "like"];
type Row = { heading: string } | { item: ActivityItem; fresh: boolean };

function List() {
  const social = useSocialActivity();
  const favorites = useFavoritesOnMenu();
  const { refreshing, refresh } = useRefresh(social, favorites);
  const first = social.data?.pages[0];
  useMarkSeen(first?.asOf, favorites.data);

  const onMenu = favorites.data?.items ?? [];
  // A newer server can send kinds this version doesn't know.
  const people = social.data?.pages.flatMap((page) => page.items).filter((item) => KINDS.includes(item.kind)) ?? [];
  const fresh = people.filter((item) => isNew(item, first?.seen));
  const earlier = people.filter((item) => !isNew(item, first?.seen));
  const rows: Row[] = [
    ...(onMenu.length ? [{ heading: "Favorites on today's menu" }, ...onMenu.map((item) => ({ item, fresh: isNew(item, favorites.data?.seen) }))] : []),
    ...(fresh.length ? [{ heading: "New" }, ...fresh.map((item) => ({ item, fresh: true }))] : []),
    ...(earlier.length ? [{ heading: "Earlier" }, ...earlier.map((item) => ({ item, fresh: false }))] : []),
  ];
  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => ("heading" in row ? row.heading : row.item.key)}
      renderItem={({ item: row }) => "heading" in row
        ? <Txt size="small" weight="semibold" color="gray500" accessibilityRole="header" style={styles.heading}>{row.heading}</Txt>
        : row.item.kind === "favorite" ? <Favorite item={row.item} fresh={row.fresh} now={social.dataUpdatedAt || favorites.dataUpdatedAt} />
        : <Social item={row.item} fresh={row.fresh} now={social.dataUpdatedAt} />}
      ListEmptyComponent={social.isPending ? <Loading />
        : social.isError ? <LoadError message={messageOf(social.error, "Couldn't load your notifications.")} onRetry={() => void social.refetch()} />
        : <Empty action="Find people to follow" onAction={() => router.dismissTo("/explore")}>No notifications yet.</Empty>}
      ListFooterComponent={people.length > 0 ? <ListEnd list={social} />
        : rows.length > 0 && social.isError ? <LoadError message="Couldn't load the rest." onRetry={() => void social.refetch()} /> : undefined}
      onEndReached={() => social.hasNextPage && !social.isError && loadMore(social)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      contentContainerStyle={{ paddingBottom: 32 }}
    />
  );
}

const nameOf = ({ meal, hall }: PostRef) => postName({ meal, hall: hall?.name ?? null });

function sentence(item: SocialItem): string {
  switch (item.kind) {
    case "follow": return "started following you.";
    case "comment": return `commented on your ${nameOf(item.post)}: “${item.body}”`;
    case "reply": return `replied to your comment: “${item.body}”`;
    case "mention": return `mentioned you in a comment: “${item.body}”`;
    case "tag": return `tagged you in their ${nameOf(item.post)}.`;
    case "like": return `liked your ${nameOf(item.post)}.`;
    case "save": return `bookmarked your ${nameOf(item.post)}.`;
  }
}

/** "Sam", or for likes "Sam and Alex" / "Sam, Alex and 3 others". */
function names(item: SocialItem): string {
  const name = shownName(item.person);
  if (item.kind !== "like" || item.others.length === 0) return name;
  const rest = item.remaining ?? item.others.length - 1;
  const second = shownName(item.others[0]);
  return rest > 0 ? `${name}, ${second} and ${rest} other${rest === 1 ? "" : "s"}` : `${name} and ${second}`;
}

function Social({ item, fresh, now }: { item: SocialItem; fresh: boolean; now: number }) {
  const colors = useColors();
  const post = item.kind === "follow" ? null : item.post;
  const open = () => post
    ? router.push({ pathname: "/post/[id]", params: { id: post.id, ...("commentId" in item && { comment: item.commentId }) } })
    : openProfile(item.person.username);
  return (
    <View style={[styles.row, fresh && { backgroundColor: colors.panel }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${names(item)} ${sentence(item)} ${timeAgo(item.at, now)}`} onPress={open}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.6 }]}>
        <Pressable accessible={false} onPress={() => openProfile(item.person.username)}><Avatar person={item.person} size={44} /></Pressable>
        <Txt size="small" style={styles.text}>
          <Txt size="small" weight="semibold">{names(item)}</Txt> {sentence(item)} <Txt size="small" color="gray500">{timeAgo(item.at, now)}</Txt>
        </Txt>
        {post?.photoPath && <Image source={photoUrl(post.photoPath)} contentFit="cover" style={[styles.photo, { backgroundColor: colors.gray100 }]} />}
      </Pressable>
      {item.kind === "follow" && <FollowButton person={item.person} iFollow={item.iFollow} followsMe />}
    </View>
  );
}

function Favorite({ item, fresh, now }: { item: FavoriteOnMenuItem; fresh: boolean; now: number }) {
  const colors = useColors();
  const places = item.places.map(({ hall, labels }) => `${hall.name} (${labels.join(", ")})`);
  const where = places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places.at(-1)}` : places[0];
  return (
    <View style={[styles.row, fresh && { backgroundColor: colors.panel }]}>
      <Pressable accessibilityRole="button" onPress={() => router.push(`/dining/${item.places[0].hall.slug}`)}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.6 }]}>
        <View style={[styles.heart, { backgroundColor: colors.gray100 }]}><Icon name="heart" size={20} color="#e0245e" fill="#e0245e" /></View>
        <Txt size="small" style={styles.text}>
          <Txt size="small" weight="semibold">{item.dishName}</Txt>, one of your favorites, is on today&apos;s menu at {where}.{" "}
          <Txt size="small" color="gray500">{timeAgo(item.at, now)}</Txt>
        </Txt>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 64 },
  text: { flex: 1, lineHeight: 20 },
  photo: { width: 44, height: 44, borderRadius: 8 },
  heart: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
