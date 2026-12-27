import type { ApiSavedMeal, ApiSaveMeal } from "@slopkins/core/api/types";
import { canLogOn } from "@slopkins/core/dates";
import { mealTitle, plateName } from "@slopkins/core/ranking/format";
import {
  applyAnswer, beginSearch, getMaxComparisons, getNeighbors, getNextComparison, getSentimentGroup, SENTIMENT_ORDER,
} from "@slopkins/core/ranking/insertion";
import type { RankedPlate, Sentiment } from "@slopkins/core/ranking/types";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Compare } from "@/components/rank/compare";
import { Details } from "@/components/rank/details";
import { Result } from "@/components/rank/result";
import { TopBar } from "@/components/rank/top-bar";
import { Button, Empty, Loading, Txt } from "@/components/ui";
import { tell } from "@/lib/alerts";
import { api, ApiError, messageOf } from "@/lib/api";
import { failure, success, tick } from "@/lib/haptics";
import { photoUrl } from "@/lib/photo";
import { usePlates, type Plate } from "@/lib/plates";
import { useRankedPlates } from "@/lib/ranked";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useMealPhoto } from "@/lib/use-meal-photo";

// Ranks a plate picked on a menu: a photo and a caption, how it was, then
// "which plate was better?". Nothing is posted until the last answer.
export default function RankScreen() {
  const colors = useColors();
  const { plate: key = "" } = useLocalSearchParams<{ plate?: string }>();
  const viewer = useViewerId();
  const { plates, change } = usePlates();
  const [saved, setSaved] = useState<(ApiSavedMeal & { plate: Plate }) | null>(null);
  const plate = plates?.[key];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      {saved ? (
        <Result plate={saved.plate} mealId={saved.mealId} list={saved.list} />
      ) : viewer && plate && canLogOn(plate.date) ? (
        <Steps
          plate={plate}
          viewer={viewer}
          onEdit={(edit) => change(key, (current) => (current ? { ...current, ...edit } : null))}
          onDrop={() => change(key, () => null)}
          onSaved={(answer) => {
            setSaved({ ...answer, plate });
            change(key, () => null);
          }}
        />
      ) : viewer && !plates ? (
        <Loading />
      ) : (
        <>
          <TopBar onBack={leave} close />
          <Empty action="Go to the menus" onAction={() => router.dismissTo("/dining")}>There&apos;s no plate to rank.</Empty>
        </>
      )}
    </SafeAreaView>
  );
}

const leave = () => (router.canGoBack() ? router.back() : router.replace("/dining"));

type Problem = { message: string; action: "retry" | "photo" | "edit" };

function Steps({ plate, viewer, onEdit, onDrop, onSaved }: {
  plate: Plate;
  viewer: string;
  onEdit: (edit: Partial<Plate>) => void;
  onDrop: () => void;
  onSaved: (answer: ApiSavedMeal) => void;
}) {
  const queries = useQueryClient();
  const ranked = useRankedPlates();
  const photo = useMealPhoto(viewer, plate.photoPath, (photoPath) => onEdit({ photoPath }));
  // The list as it was when the verdict was picked, so a reload can't change it mid-comparison.
  const [list, setList] = useState<RankedPlate[]>([]);
  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  /** True: your new plate was better. Null: too close to call. */
  const [answers, setAnswers] = useState<(boolean | null)[]>([]);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** Where these answers leave the search in a verdict's group. */
  function search(plates: RankedPlate[], verdict: Sentiment, given: (boolean | null)[]) {
    const group = getSentimentGroup(plates, verdict);
    const range = given.reduce((current, won) => applyAnswer(current, won), beginSearch(group));
    return { group, range, opponent: getNextComparison(group, range) };
  }

  const now = sentiment && search(list, sentiment, answers);
  const opponent = now?.opponent ?? null;

  // Load the photos that could come up next, so they show the moment they're needed.
  const next = sentiment === null
    ? SENTIMENT_ORDER.map((verdict) => search(ranked.data ?? [], verdict, []).opponent)
    : opponent ? [true, false].map((won) => search(list, sentiment, [...answers, won]).opponent) : [];
  const nextPhotos = next.flatMap((other) => (other?.photo_path ? [photoUrl(other.photo_path)] : [])).join(" ");
  useEffect(() => {
    if (nextPhotos) void Image.prefetch(nextPhotos.split(" ")).catch(() => {});
  }, [nextPhotos]);

  /** Moves to a step, and saves if it's the one where the plate's place is known. */
  function go(plates: RankedPlate[], verdict: Sentiment, given: (boolean | null)[]) {
    setList(plates);
    setSentiment(verdict);
    setAnswers(given);
    setProblem(null);
    setNotice(null);
    if (!search(plates, verdict, given).opponent) void saveAt(plates, verdict, given);
  }

  async function saveAt(plates: RankedPlate[], verdict: Sentiment, given: (boolean | null)[], withPhoto = true) {
    setProblem(null);
    let photoPath: string | null = null;
    if (withPhoto) {
      try {
        photoPath = await photo.finish();
      } catch {
        failure();
        return setProblem({ message: "Your photo didn't upload.", action: "photo" });
      }
    }
    const { group, range } = search(plates, verdict, given);
    try {
      const answer = await api<ApiSavedMeal>("/meals", {
        method: "POST",
        body: {
          clientId: plate.clientId,
          hallSlug: plate.hallSlug,
          menuTypeSlug: plate.menuTypeSlug,
          serviceDate: plate.date,
          foodIds: plate.dishes.map((dish) => dish.id),
          dishSources: Object.fromEntries(plate.dishes.map((dish) => [dish.id, dish.source])),
          photoPath,
          caption: plate.caption,
          customTitle: plate.title,
          tagged: plate.tagged.map((person) => person.id),
          sentiment: verdict,
          ...getNeighbors(group, range.low),
        } satisfies ApiSaveMeal,
      });
      success();
      onSaved(answer);
      // A new post changes scores, lists and the feed everywhere.
      void queries.invalidateQueries({ predicate: ({ queryKey }) => !["plates", "menus", "dish"].includes(String(queryKey[0])) });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "failed";
      if (code === "list_changed") return compareAgain(verdict);
      if (code === "already_saved") {
        onDrop();
        tell("Already posted", "You posted this plate before and deleted it since. Pick it on the menu again to post it again.");
        return leave();
      }
      failure();
      setProblem({ message: messageOf(error), action: code === "blocked_text" ? "edit" : "retry" });
    }
  }

  /** The list was changed somewhere else, so the answers may not hold anymore. */
  async function compareAgain(verdict: Sentiment) {
    const { data } = await ranked.refetch();
    if (!data) return setProblem({ message: "Your list changed and couldn't be loaded again.", action: "retry" });
    setNotice("Your list changed on another device, so compare again.");
    setList(data);
    setAnswers([]);
    // Nothing left to compare with: its place is known now, so try once more.
    if (!search(data, verdict, []).opponent) setProblem({ message: "Your list changed on another device.", action: "retry" });
  }

  const names = plate.dishes.map((dish) => dish.name);
  const context = mealTitle({
    hall_slug: plate.hallSlug, meal: plate.meal,
    tabs: [...new Set(plate.dishes.flatMap((dish) => (dish.source ? [dish.source.tab] : [])))],
  });

  if (sentiment === null) {
    return (
      <Details
        plate={plate}
        context={context}
        photo={photo}
        ready={ranked.data !== undefined}
        error={ranked.isError && !ranked.data ? "Couldn't load your list." : null}
        onRetry={() => void ranked.refetch()}
        onEdit={onEdit}
        onBack={leave}
        onVerdict={(verdict) => {
          tick();
          go(ranked.data ?? [], verdict, []);
        }}
      />
    );
  }

  const back = () => {
    setProblem(null);
    setNotice(null);
    if (answers.length > 0) setAnswers(answers.slice(0, -1));
    else setSentiment(null);
  };

  if (opponent) {
    return (
      <Compare
        names={plate.title.trim() || plateName(names)}
        context={context}
        date={plate.date}
        photo={photo.local?.uri ?? (plate.photoPath ? photoUrl(plate.photoPath) : null)}
        opponent={opponent}
        question={answers.length + 1}
        most={getMaxComparisons(now!.group)}
        notice={notice}
        backLabel={answers.length > 0 ? "Undo last answer" : "Change your verdict"}
        onBack={back}
        onAnswer={(won) => {
          tick();
          go(list, sentiment, [...answers, won]);
        }}
      />
    );
  }

  // Its place is known, and it's being saved.
  return (
    <ScrollView contentContainerStyle={styles.saving}>
      <Txt size="heading" color="gray500" style={styles.center}>{plate.title.trim() || plateName(names)}</Txt>
      {problem ? (
        <View accessibilityLiveRegion="polite" style={styles.problem}>
          <Txt color="disliked" style={styles.center}>{problem.message}</Txt>
          {problem.action !== "edit" && <Button label="Try again" onPress={() => void saveAt(list, sentiment, answers)} />}
          {problem.action === "photo" && (
            <Button label="Post without the photo" variant="secondary" onPress={() => { photo.remove(); void saveAt(list, sentiment, answers, false); }} />
          )}
          {problem.action === "edit"
            ? <Button label="Edit your post" onPress={() => { setProblem(null); setAnswers([]); setSentiment(null); }} />
            : <Button label="Change your answers" variant="ghost" onPress={back} />}
        </View>
      ) : (
        <>
          <Txt accessibilityLiveRegion="polite" color="gray500">
            {photo.status === "uploading" ? "Uploading your photo…" : "Placing it on your list…"}
          </Txt>
          <Loading />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  saving: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 },
  problem: { alignSelf: "stretch", gap: 10, paddingTop: 8 },
  center: { textAlign: "center" },
});
