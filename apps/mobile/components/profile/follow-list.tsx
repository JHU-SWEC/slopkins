import { shownName } from "@slopkins/core/profile/shared";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { messageOf } from "@/lib/api";
import { loadMore } from "@/lib/pages";
import { useFollowList } from "@/lib/people";
import { useProfile } from "@/lib/profile";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useRefresh } from "@/lib/use-refresh";
import { ListEnd } from "../list-end";
import { FollowRow } from "../person-row";
import { Empty, Loading, LoadError, Txt } from "../ui";
import type { ProfileData } from "./header";

type Kind = "followers" | "following";

/** Who follows someone and who they follow, as two tabs. */
export function FollowListScreen({ start }: { start: Kind }) {
  const { username } = useLocalSearchParams<{ username: string }>();
  const profile = useProfile({ username });
  return (
    <>
      <Stack.Screen options={{ title: profile.data ? shownName(profile.data.profile) : `@${username}` }} />
      {profile.data ? <People data={profile.data} start={start} />
        : profile.isPending ? <Loading />
        : profile.isError ? <LoadError message={messageOf(profile.error, "Couldn't load this list.")} onRetry={() => void profile.refetch()} />
        : <Empty>There&apos;s no one called @{username} on Slopkins.</Empty>}
    </>
  );
}

function People({ data, start }: { data: ProfileData; start: Kind }) {
  const colors = useColors();
  const isMe = useViewerId() === data.profile.id;
  const [kind, setKind] = useState(start);
  const list = useFollowList(data.profile.id, kind);
  const { refreshing, refresh } = useRefresh(list);
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: colors.gray200 }]}>
        {(["followers", "following"] as const).map((each) => (
          <Pressable key={each} accessibilityRole="tab" accessibilityState={{ selected: each === kind }} onPress={() => setKind(each)}
            style={[styles.tab, { borderColor: each === kind ? colors.accent : "transparent" }]}>
            <Txt size="small" weight="semibold" maxFontSizeMultiplier={1.6} color={each === kind ? "foreground" : "gray500"}>
              {data[each]} {each === "followers" && data.followers === 1 ? "follower" : each}
            </Txt>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={people}
        keyExtractor={(person) => person.id}
        renderItem={({ item }) => <FollowRow person={item} />}
        ListEmptyComponent={list.isPending ? <Loading />
          : list.isError ? <LoadError message={messageOf(list.error, "Couldn't load this list.")} onRetry={() => void list.refetch()} />
          : isMe && kind === "following"
            ? <Empty action="Find people to follow" onAction={() => router.dismissTo("/explore")}>You aren&apos;t following anyone yet.</Empty>
            : <Empty>{kind === "following" ? "Not following anyone yet." : isMe ? "No followers yet. Share your profile so friends can find you." : "No followers yet."}</Empty>}
        ListFooterComponent={people.length > 0 ? <ListEnd list={list} /> : undefined}
        onEndReached={() => list.hasNextPage && !list.isError && loadMore(list)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderBottomWidth: 2 },
});
