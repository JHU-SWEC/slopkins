import { formatDay, menuDays, pickMenuDate } from "@slopkins/core/dates";
import { friendsLine } from "@slopkins/core/dining/friends";
import { buildSections, mealStatus, SORTS, type SortKey } from "@slopkins/core/dining/sections";
import { getHall, stationLabel, type Hall } from "@slopkins/core/halls";
import { servingNowIndex } from "@slopkins/core/hours";
import type { MenuDish, MenuTab } from "@slopkins/core/menu-types";
import { shownName } from "@slopkins/core/profile/shared";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { bandOf } from "@slopkins/core/ranking/score";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, TextInput, View } from "react-native";
import { DayStrip } from "@/components/day-strip";
import { DishSheet } from "@/components/dish-sheet";
import { Icon } from "@/components/icon";
import { RawMeatAlerts } from "@/components/raw-meat";
import { Avatar, Divider, Empty, IconButton, LinkText, Loading, LoadError, Score, Txt } from "@/components/ui";
import { choose } from "@/lib/alerts";
import { messageOf } from "@/lib/api";
import { tick } from "@/lib/haptics";
import { useDishList, useDishScores, useFriendsByHall, useMenus, useRawMeatAlerts } from "@/lib/menus";
import { useViewerId } from "@/lib/session";
import { FONTS, useColors } from "@/lib/theme";
import { useToday } from "@/lib/today";
import { useRefresh } from "@/lib/use-refresh";

// One hall's menu for a day: today, or any day from last week through next week.
export default function HallMenuScreen() {
  const { slug, date } = useLocalSearchParams<{ slug: string; date?: string }>();
  const hall = getHall(slug);
  return (
    <>
      <Stack.Screen options={{ title: hall?.name ?? "Menus" }} />
      {hall ? <HallMenu key={hall.slug} hall={hall} linkedDate={date} /> : <Empty>That dining hall doesn&apos;t exist.</Empty>}
    </>
  );
}

function HallMenu({ hall, linkedDate }: { hall: Hall; linkedDate: string | undefined }) {
  const today = useToday();
  // The BLC cafe's and the student center's menus are the same every day.
  const fixedMenu = hall.source !== "nutrislice";
  // null means today, so the screen moves on at midnight.
  const [picked, setPicked] = useState<string | null>(() => {
    const day = pickMenuDate(linkedDate, today);
    return day === today ? null : day;
  });
  const date = fixedMenu ? today : pickMenuDate(picked, today);

  const menus = useMenus(hall.slug, date);
  const scores = useDishScores(hall.slug, date, menus.data);
  const alerts = useRawMeatAlerts(date, date <= today);
  const { refreshing, refresh } = useRefresh(menus, scores, alerts);

  const days = !fixedMenu && (
    <DayStrip days={menuDays(today)} date={date} today={today} onPick={(day) => setPicked(day === today ? null : day)} />
  );
  if (!menus.data?.tabs.length) {
    return (
      <ScrollView contentContainerStyle={{ paddingTop: 8 }}>
        {days}
        {menus.isError ? (
          <LoadError message={messageOf(menus.error, "Couldn't load this menu.")} onRetry={() => void menus.refetch()} />
        ) : menus.isPending ? <Loading /> : <Empty>Nothing posted.</Empty>}
      </ScrollView>
    );
  }
  return (
    <Menu
      key={date}
      hall={hall}
      tabs={menus.data.tabs}
      date={date}
      today={today}
      scores={scores.data ?? {}}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      top={
        <>
          {days}
          <View style={styles.inset}>
            {date === today && <FriendsHere hall={hall} />}
            <RawMeatAlerts
              alerts={(alerts.data ?? []).filter((alert) => alert.hallSlug === hall.slug)}
              title={date === today ? "Raw meat reported today" : `Raw meat reported ${formatDay(date)}`}
            />
          </View>
        </>
      }
    />
  );
}

/** A station or list with its dishes, or the folded "Always here" line. */
type Section = { key: string; title: string; data: Row[]; station: boolean };
type Row = { kind: "dish"; dish: MenuDish } | { kind: "always"; names: string };

function Menu({ hall, tabs, date, today, scores, refreshControl, top }: {
  hall: Hall;
  tabs: MenuTab[];
  date: string;
  today: string;
  scores: Record<number, DishScore>;
  refreshControl: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
  top: React.ReactNode;
}) {
  const colors = useColors();
  const viewer = useViewerId();
  const favorites = useDishList("favorites").data;
  const isToday = date === today;
  // Today opens on the meal being served now, or the next one.
  const [pickedTab, setPickedTab] = useState<string | null>(null);
  const tab = tabs.find((t) => t.menuTypeSlug === pickedTab) ?? tabs[isToday ? Math.max(servingNowIndex(hall.slug, tabs), 0) : 0];
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey | null>(null);
  const [showAlways, setShowAlways] = useState(false);
  const [open, setOpen] = useState<MenuDish | null>(null);

  const hasNutrition = viewer !== null && tab.dishes.some((dish) => dish.calories !== null);
  const sortKey = hasNutrition ? sort ?? "menu" : "menu";
  const dayWord = hall.source !== "nutrislice" ? null
    : isToday ? "today" : formatDay(date, { weekday: "long", month: undefined, day: undefined });
  const layout = useMemo(
    () => buildSections(tab, scores, query, sortKey, "serving", dayWord, null),
    [tab, scores, query, sortKey, dayWord],
  );

  const sections = useMemo(() => {
    const rows = (dishes: MenuDish[]): Row[] => dishes.map((dish) => ({ kind: "dish", dish }));
    const stations = (groups: [string, MenuDish[]][], prefix: string): Section[] =>
      groups.map(([name, dishes]) => ({
        key: `${prefix}-${name}`, title: stationLabel(name, tab.meal), data: rows(dishes), station: true,
      }));
    const list: Section[] = layout.headline.map((section, index) => ({
      key: `top-${index}`, title: section.title, data: rows(section.dishes), station: !!section.byStation,
    }));
    list.push(...stations(layout.rest, "rest"));
    if (layout.staples.length === 0) return list;
    // Searching looks through everything, so the everyday dishes show too.
    if (showAlways || query) return [...list, ...stations(layout.staples, "always")];
    const names = layout.staples.map(([name]) => stationLabel(name, tab.meal)).join(", ");
    return [...list, { key: "always", title: "Always here", data: [{ kind: "always", names } as const], station: false }];
  }, [layout, showAlways, query, tab.meal]);

  const status = isToday ? mealStatus(hall.slug, tab) : null;
  const unit = SORTS.find((s) => s.key === sortKey)!.unit;

  /** The small line under a dish: its station, price, and calories or whatever the menu is sorted by. */
  function metaFor(dish: MenuDish, station: boolean) {
    const amount = sortKey === "menu" ? dish.calories : dish.nutrition[sortKey];
    return [
      !station && stationLabel(dish.station, tab.meal),
      dish.price,
      favorites?.includes(dish.id) && "your favorite",
      hasNutrition && sort !== null && (amount === null ? sortKey !== "menu" && "—" : `${amount}${unit || " cal"}`),
    ].filter(Boolean).join(" · ");
  }

  function pickSort() {
    choose([
      ...SORTS.map((option) => ({
        label: option.key === "menu" ? "Show calories, best first" : option.label,
        onPress: () => setSort(option.key),
      })),
      ...(sort === null ? [] : [{ label: "Hide macros", onPress: () => setSort(null) }]),
    ], "Macros");
  }

  return (
    <>
      <SectionList
        sections={sections}
        keyExtractor={(row) => (row.kind === "dish" ? String(row.dish.id) : row.kind)}
        stickySectionHeadersEnabled
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 48 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {top}
            {tabs.length > 1 && (
              <Tabs tabs={tabs} current={tab.menuTypeSlug} onPick={(next) => { setPickedTab(next); setQuery(""); }} />
            )}
            {(!!status || hasNutrition) && (
              <View style={[styles.inset, styles.status]}>
                <Txt size="small" color="gray500" style={{ flex: 1 }}>{status}</Txt>
                {hasNutrition && (
                  <LinkText size="small" color="gray600" onPress={pickSort}>
                    {sort === null ? "Macros" : SORTS.find((s) => s.key === sort)!.label}
                  </LinkText>
                )}
              </View>
            )}
            {tab.dishes.length > 0 && (
              <View style={[styles.search, { borderColor: colors.gray300 }]}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={`Search ${tab.label.toLowerCase()}`}
                  placeholderTextColor={colors.gray500}
                  accessibilityLabel="Search dishes"
                  autoCorrect={false}
                  returnKeyType="search"
                  style={[styles.input, { color: colors.foreground }]}
                />
                {!!query && (
                  <IconButton label="Clear search" onPress={() => setQuery("")}><Icon name="close" size={16} color={colors.gray500} /></IconButton>
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          <Empty>
            {query.trim() ? `No dishes match “${query.trim()}”.`
              : `Nothing posted for ${tab.label.toLowerCase()} ${isToday ? "today" : `on ${dayWord}`}.`}
          </Empty>
        }
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={[styles.header, { backgroundColor: colors.background }]}>
              <Txt size="small" weight="medium" color="gray500" accessibilityRole="header">{section.title}</Txt>
            </View>
          ) : null
        }
        renderItem={({ item, section }) =>
          item.kind === "dish" ? (
            <DishRow dish={item.dish} meta={metaFor(item.dish, section.station)} score={scores[item.dish.id]} onOpen={() => setOpen(item.dish)} />
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setShowAlways(true)} style={[styles.inset, { gap: 6, paddingVertical: 10 }]}>
              <Txt color="gray600">{item.names}</Txt>
              <Txt size="small" style={{ textDecorationLine: "underline" }}>Show all {layout.staplesCount}</Txt>
            </Pressable>
          )
        }
        ListFooterComponent={
          <View style={[styles.inset, { paddingTop: 24, gap: 6 }]}>
            {tab.dishes.length > 0 && Object.keys(scores).length > 0 && (
              <Txt size="tiny" color="gray500">Scores average every Slopkins plate the dish was on, out of 10.</Txt>
            )}
            <Txt size="tiny" color="gray500">
              Menus and allergens come from the dining halls and may be wrong. If you have an allergy, ask the staff.
            </Txt>
          </View>
        }
      />
      <DishSheet dish={open} onClose={() => setOpen(null)} hallSlug={hall.slug} tab={tab} date={date} score={open ? scores[open.id] : undefined} />
    </>
  );
}

function DishRow({ dish, meta, score, onOpen }: { dish: MenuDish; meta: string; score: DishScore | undefined; onOpen: () => void }) {
  return (
    <View style={styles.inset}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[dish.name, meta, score && `score ${score.score.toFixed(1)}`].filter(Boolean).join(", ")}
        onPress={onOpen}
        style={({ pressed }) => [styles.dish, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt>{dish.name}</Txt>
          {!!meta && <Txt size="small" color="gray500">{meta}</Txt>}
        </View>
        {score && <Score score={score.score} sentiment={bandOf(score.score)} size={16} />}
      </Pressable>
      <Divider />
    </View>
  );
}

function Tabs({ tabs, current, onPick }: { tabs: MenuTab[]; current: string; onPick: (menuTypeSlug: string) => void }) {
  const colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {tabs.map((tab) => {
        const on = tab.menuTypeSlug === current;
        return (
          <Pressable key={tab.menuTypeSlug} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onPress={() => { tick(); onPick(tab.menuTypeSlug); }}
            style={[styles.tab, { borderBottomColor: on ? colors.foreground : "transparent" }]}>
            <Txt weight={on ? "medium" : "regular"} color={on ? "foreground" : "gray500"}>{tab.label}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function FriendsHere({ hall }: { hall: Hall }) {
  const colors = useColors();
  const friends = useFriendsByHall().data?.get(hall.slug) ?? [];
  if (friends.length === 0) return null;
  return (
    <View style={styles.friends}>
      {friends.slice(0, 3).map((friend, index) => (
        <View key={friend.id} style={[styles.friend, { borderColor: colors.background }, index > 0 && { marginLeft: -14 }]}>
          <Avatar person={friend} size={24} />
        </View>
      ))}
      <Txt size="small" color="gray500" style={{ flex: 1 }}>{friendsLine(friends.map(shownName))}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: 20 },
  status: { flexDirection: "row", alignItems: "center", gap: 12 },
  search: { flexDirection: "row", alignItems: "center", marginHorizontal: 20, borderWidth: 1, borderRadius: 999, minHeight: 44 },
  input: { flex: 1, fontFamily: FONTS.regular, fontSize: 16, paddingHorizontal: 16, paddingVertical: 10 },
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 6 },
  dish: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 48 },
  tabs: { gap: 20, paddingHorizontal: 20 },
  tab: { minHeight: 40, justifyContent: "center", borderBottomWidth: 2 },
  friends: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 8 },
  friend: { borderWidth: 2, borderRadius: 999 },
});
