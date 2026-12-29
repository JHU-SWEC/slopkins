import type { ApiHall } from "@slopkins/core/api/types";
import type { HallFriend } from "@slopkins/core/dining/friends";
import { shownName } from "@slopkins/core/profile/shared";
import { bandOf, formatScore } from "@slopkins/core/ranking/score";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Icon } from "@/components/icon";
import { RawMeatAlerts } from "@/components/raw-meat";
import { Avatar, Divider, IconButton, Loading, LoadError, Score, Txt } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useFriendsByHall, useHalls, useRawMeatAlerts } from "@/lib/menus";
import { readSaved, save } from "@/lib/saved";
import { useColors } from "@/lib/theme";
import { useToday } from "@/lib/today";
import { useRefresh } from "@/lib/use-refresh";

// Every hall: whether it's open, and its best dish right now. Pick one to see its menu.
export default function Menus() {
  const halls = useHalls();
  const alerts = useRawMeatAlerts(useToday());
  const friends = useFriendsByHall();
  const { refreshing, refresh } = useRefresh(halls, alerts, friends);

  return (
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Txt size="title" weight="medium" accessibilityRole="header">Menus</Txt>
      <Hint />
      <RawMeatAlerts alerts={alerts.data ?? []} title="Raw meat reported today" showHall />
      {halls.data ? (
        <View>
          {halls.data.halls.map((hall) => (
            <HallRow key={hall.slug} hall={hall} friends={hall.open ? friends.data?.get(hall.slug) ?? [] : []} />
          ))}
          <Txt size="tiny" color="gray500" style={{ paddingTop: 12 }}>
            Each hall&apos;s number is its top-rated dish right now, out of 10.
          </Txt>
        </View>
      ) : halls.isError ? (
        <LoadError message={messageOf(halls.error, "Couldn't load the halls.")} onRetry={() => void halls.refetch()} />
      ) : (
        <Loading />
      )}
    </ScrollView>
  );
}

function HallRow({ hall, friends }: { hall: ApiHall; friends: HallFriend[] }) {
  const colors = useColors();
  const names = friends.slice(0, 3).map(shownName).join(", ");
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          hall.name, hall.status, hall.top && `${hall.top.label}, ${hall.top.name}, score ${formatScore(hall.top.score)}`,
          names && `${names} ate here today`,
        ].filter(Boolean).join(". ")}
        onPress={() => router.push({ pathname: "/dining/[slug]", params: { slug: hall.slug } })}
        style={({ pressed }) => [styles.hall, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Txt size="heading" weight="medium">{hall.name}</Txt>
          <Txt size="small" color="gray500">{hall.status}</Txt>
          {hall.top && <Txt size="small" color={hall.open ? "foreground" : "gray500"}>{hall.top.name}</Txt>}
        </View>
        {friends.length > 0 && (
          <View style={{ flexDirection: "row" }}>
            {friends.slice(0, 3).map((friend, index) => (
              <View key={friend.id} style={[styles.friend, { borderColor: colors.background }, index > 0 && { marginLeft: -8 }]}>
                <Avatar person={friend} size={24} />
              </View>
            ))}
          </View>
        )}
        {hall.top && <Score score={hall.top.score} sentiment={bandOf(hall.top.score)} />}
        <Icon name="forward" size={16} color={colors.gray400} />
      </Pressable>
      <Divider />
    </>
  );
}

const HINT = "menus-hint";

/** Shown once, in place of the website's tour. */
function Hint() {
  const colors = useColors();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    readSaved<boolean>(HINT).then((closed) => setShown(!closed));
  }, []);
  if (!shown) return null;
  return (
    <View style={[styles.hint, { backgroundColor: colors.panel }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt weight="medium">Just ate?</Txt>
        <Txt size="small" color="gray600">Pick your hall, tap what was on your plate, then rate it against your other plates.</Txt>
      </View>
      <IconButton label="Close this hint" onPress={() => { setShown(false); void save(HINT, true); }}>
        <Icon name="close" size={16} color={colors.gray500} />
      </IconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingTop: 0, gap: 16 },
  hall: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  friend: { borderWidth: 2, borderRadius: 999 },
  hint: { flexDirection: "row", alignItems: "flex-start", borderRadius: 16, padding: 14, paddingRight: 6 },
});
