import { awardRows, awardsWeek, plateCount } from "@slopkins/core/dining/queries";
import { getHall } from "@slopkins/core/halls";
import { bandOf } from "@slopkins/core/ranking/score";
import { router } from "expo-router";
import { Fragment, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { FollowRow, PersonRow } from "@/components/person-row";
import { PlateRow } from "@/components/plate-row";
import { Divider, Empty, IconButton, LinkText, Loading, LoadError, Txt } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useDiscover, useSearch } from "@/lib/explore";
import { useViewerId } from "@/lib/session";
import { FONTS, useColors } from "@/lib/theme";
import { useRefresh } from "@/lib/use-refresh";

// Find people and dishes. Before you type: Slop of the Week, plates ranked
// today, the leaderboard, and people to follow.
export default function Explore() {
  const colors = useColors();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    // Wait for a pause in typing.
    const timer = setTimeout(() => setQuery(text.trim()), text.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [text]);
  const discover = useDiscover();
  const { refreshing, refresh } = useRefresh(...Object.values(discover));

  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={query ? undefined : <RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Txt size="title" weight="medium" accessibilityRole="header" style={{ paddingHorizontal: 16, paddingBottom: 14 }}>Explore</Txt>
      <View style={[styles.search, { backgroundColor: colors.gray100 }]}>
        <Icon name="search" size={18} color={colors.gray500} strokeWidth={2} />
        <TextInput value={text} onChangeText={setText} placeholder="Search people and dishes" placeholderTextColor={colors.gray500}
          accessibilityLabel="Search people and dishes" autoCapitalize="none" autoCorrect={false} returnKeyType="search" maxLength={50}
          style={[styles.input, { color: colors.foreground }]} />
        {!!text && <IconButton label="Clear" onPress={() => setText("")}><Icon name="close" size={16} color={colors.gray500} /></IconButton>}
      </View>
      {query ? <Results key={query} query={query} /> : <Discover data={discover} />}
    </ScrollView>
  );
}

function Discover({ data: { awards, today, leaderboard, suggested } }: { data: ReturnType<typeof useDiscover> }) {
  const viewer = useViewerId();
  const all = [awards, today, leaderboard, suggested];
  if (all.every((query) => query.isPending)) return <Loading />;
  if (all.every((query) => query.isError)) {
    return <LoadError message={messageOf(awards.error, "Couldn't load this.")} onRetry={() => all.forEach((query) => void query.refetch())} />;
  }
  const rows = awards.data ? awardRows(awards.data) : [];
  const week = awards.data && awardsWeek(awards.data);
  return (
    <>
      {rows.length > 0 && (
        <Section title="Slop of the Week" right={<Txt size="small" color="gray500">{week!.ends} · {week!.range}</Txt>}>
          {rows.map(({ label, emoji, award, detail, hallSlug }) => (
            <PlateRow key={label} lead={<Txt accessible={false} allowFontScaling={false} style={styles.emoji}>{emoji}</Txt>} over={label} title={award.name} detail={detail}
              score={{ score: award.score, sentiment: bandOf(award.score) }}
              onPress={hallSlug ? () => router.push(`/dining/${hallSlug}`) : undefined} />
          ))}
        </Section>
      )}
      {!!today.data?.length && (
        <Section title="Ranked today">
          {today.data.map((plate) => (
            <PlateRow key={plate.meal_id} photo={plate.photo_path} title={plate.title} detail={plate.detail} score={plate}
              onPress={() => router.push(`/post/${plate.meal_id}`)} />
          ))}
        </Section>
      )}
      {!!leaderboard.data?.length && (
        <Section title="Leaderboard">
          {leaderboard.data.map((person, index) => (
            <View key={person.id} style={{ flexDirection: "row", alignItems: "center" }}>
              <Txt color="gray500" maxFontSizeMultiplier={1.3} style={styles.place}>{index + 1}</Txt>
              <View style={{ flex: 1 }}>
                <PersonRow person={person} detail={person.id === viewer ? "You" : `@${person.username}`}
                  right={<Txt size="small" color="gray500">{plateCount(person.plates)}</Txt>} />
              </View>
            </View>
          ))}
        </Section>
      )}
      {!!suggested.data?.length && (
        <Section title="Suggested for you">{suggested.data.map((person) => <FollowRow key={person.id} person={person} />)}</Section>
      )}
    </>
  );
}

/** Rows of each kind before "See all". */
const SHOWN = 5;

function Results({ query }: { query: string }) {
  const [only, setOnly] = useState<"people" | "dishes" | null>(null);
  const search = useSearch(query);
  if (search.isError) return <LoadError message={messageOf(search.error, "Couldn't search.")} onRetry={() => void search.refetch()} />;
  if (!search.data) return <Loading />;
  const { people, dishes } = search.data;
  if (people.length + dishes.length === 0) return search.isPlaceholderData ? <Loading /> : <Empty>Nothing matches “{query}”.</Empty>;
  const more = (kind: "people" | "dishes", count: number) =>
    only === kind ? <LinkText size="small" color="gray500" onPress={() => setOnly(null)}>All results</LinkText>
      : count > SHOWN ? <LinkText size="small" color="gray500" onPress={() => setOnly(kind)}>See all</LinkText> : undefined;
  const shown = only ? 25 : SHOWN;
  return (
    <View style={search.isPlaceholderData && { opacity: 0.5 }}>
      {people.length > 0 && only !== "dishes" && (
        <Section title="People" right={more("people", people.length)}>
          {people.slice(0, shown).map((person) => <FollowRow key={person.id} person={person} />)}
        </Section>
      )}
      {dishes.length > 0 && only !== "people" && (
        <Section title="Dishes" right={more("dishes", dishes.length)}>
          {dishes.slice(0, shown).map((dish) => {
            const hall = getHall(dish.hallSlug ?? "");
            return (
              <PlateRow key={dish.id} title={dish.name}
                detail={[hall?.name, dish.plates === 0 ? "Not ranked yet" : plateCount(dish.plates)].filter(Boolean).join(" · ")}
                score={dish.score === null ? null : { score: dish.score, sentiment: bandOf(dish.score) }}
                onPress={hall ? () => router.push(`/dining/${hall.slug}`) : undefined} />
            );
          })}
        </Section>
      )}
    </View>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <View style={{ paddingTop: 32 }}>
      <View style={styles.sectionHead}>
        <Txt size="heading" accessibilityRole="header">{title}</Txt>
        {right}
      </View>
      {children.map((row, index) => <Fragment key={index}><Divider />{row}</Fragment>)}
      <Divider />
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginHorizontal: 16, borderRadius: 12, paddingLeft: 12, paddingRight: 4 },
  input: { flex: 1, minHeight: 44, fontFamily: FONTS.regular, fontSize: 16 },
  sectionHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  emoji: { fontSize: 24, lineHeight: 30, width: 34, textAlign: "center" },
  place: { width: 36, paddingLeft: 16, fontVariant: ["tabular-nums"] },
});
