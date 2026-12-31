import { countByDish } from "@slopkins/core/dining/raw-meat";
import { stationLabel, type HallSlug } from "@slopkins/core/halls";
import type { MenuDish, MenuTab } from "@slopkins/core/menu-types";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { bandOf } from "@slopkins/core/ranking/score";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { tick } from "@/lib/haptics";
import { useBestPlates, useDishDetails, useDishList, useMyRawMeatReports, useRawMeatAlerts, useToggleDishList, useToggleRawMeat } from "@/lib/menus";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useToday } from "@/lib/today";
import { Icon } from "./icon";
import { NutritionLabel } from "./nutrition-label";
import { PlateRow } from "./plate-row";
import { Sheet } from "./sheet";
import { Button, Divider, LinkText, Score, Txt } from "./ui";

type Props = {
  dish: MenuDish;
  hallSlug: HallSlug;
  tab: MenuTab;
  date: string;
  score: DishScore | undefined;
  /** Goes above the lists, e.g. "Add to your plate". */
  actions?: React.ReactNode;
};

/** Everything about one dish: its score, your lists, raw meat reports, nutrition and ingredients. */
export function DishSheet({ dish, onClose, onClosed, ...props }: Omit<Props, "dish"> & {
  dish: MenuDish | null; onClose: () => void; onClosed: () => void;
}) {
  return (
    <Sheet open={dish !== null} onClose={onClose} onClosed={onClosed} title={dish?.name ?? ""} subtitle={dish ? stationLabel(dish.station, props.tab.meal) : undefined}>
      {dish && <Dish key={dish.id} dish={dish} onClose={onClose} {...props} />}
    </Sheet>
  );
}

function Dish({ dish, hallSlug, tab, date, score, actions, onClose }: Props & { onClose: () => void }) {
  const viewer = useViewerId();
  const today = useToday();
  const hasNutrition = Object.values(dish.nutrition).some((value) => value !== null);
  const menu = { hallSlug, menuTypeSlug: tab.menuTypeSlug };

  function signIn() {
    onClose();
    router.push("/sign-in?back=1");
  }

  return (
    <>
      <View style={{ gap: 6 }}>
        {score ? (
          <View style={styles.score}>
            <Score score={score.score} sentiment={bandOf(score.score)} />
            <Txt color="gray600">from {score.plates === 1 ? "1 plate" : `${score.plates} plates`}</Txt>
          </View>
        ) : (
          <Txt color="gray600">No scores yet. Be the first to try it.</Txt>
        )}
        {dish.tags.length > 0 && <Txt size="small" color="gray500">{dish.tags.join(" · ")}</Txt>}
      </View>

      <BestPlates name={dish.name} onClose={onClose} />

      {actions}
      {viewer && <Lists dish={dish} menu={{ ...menu, date }} />}
      {date === today && (viewer
        ? <RawMeat dish={dish} menu={menu} today={today} />
        : <Button label="Log in to report raw meat" variant="secondary" onPress={signIn} />)}

      {viewer && hasNutrition && <NutritionLabel nutrition={dish.nutrition} size={dish.servingSize ?? "1 serving"} />}
      {viewer && !hasNutrition && <Txt size="small" color="gray500">The dining hall hasn&apos;t posted nutrition info for this item.</Txt>}
      {!viewer && <LinkText color="gray600" onPress={signIn}>Log in to see nutrition facts and ingredients</LinkText>}
      {viewer && <Ingredients dish={dish} hallSlug={hallSlug} date={date} />}
      <Txt size="small" color="gray500">
        Nutrition, ingredients and allergens come from the dining halls and may be wrong. If you have an allergy, ask the staff.
      </Txt>
    </>
  );
}

/** Opened once, it starts open on the next dish too, until the app restarts. */
let bestPlatesOpen = false;

/**
 * Photos of the best-liked plates the dish was on: what it looks like on a
 * plate. Closed by default so the sheet stays short; read once it's opened.
 */
function BestPlates({ name, onClose }: { name: string; onClose: () => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(bestPlatesOpen);
  const plates = useBestPlates(name, open);
  function toggle() {
    tick();
    bestPlatesOpen = !open;
    setOpen(!open);
  }
  return (
    <View>
      <Divider />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [styles.disclosure, pressed && { opacity: 0.6 }]}>
        <Txt style={{ flex: 1 }}>Best plates with it</Txt>
        <View style={open && { transform: [{ rotate: "180deg" }] }}>
          <Icon name="down" size={16} color={colors.gray500} />
        </View>
      </Pressable>
      {open && (plates.data ? (
        plates.data.length > 0 ? (
          <View style={{ marginHorizontal: -16 }}>
            {plates.data.map((plate) => (
              <PlateRow key={plate.meal_id} photo={plate.photo_path} title={plate.title} detail={plate.detail} score={plate}
                onPress={() => { onClose(); router.push(`/post/${plate.meal_id}`); }} />
            ))}
          </View>
        ) : <Txt size="small" color="gray500" style={styles.note}>No photos of it yet.</Txt>
      ) : plates.isError ? (
        <LinkText size="small" color="gray500" style={styles.note} onPress={() => void plates.refetch()}>Couldn&apos;t load photos. Tap to try again.</LinkText>
      ) : <Txt size="small" color="gray500" style={styles.note}>Loading…</Txt>)}
      <Divider />
    </View>
  );
}

function Lists({ dish, menu }: { dish: MenuDish; menu: { hallSlug: HallSlug; menuTypeSlug: string; date: string } }) {
  const favorites = useDishList("favorites");
  const wantToTry = useDishList("want-to-try");
  const setFavorite = useToggleDishList("favorites", menu);
  const setWantToTry = useToggleDishList("want-to-try", menu);
  if (!favorites.data || !wantToTry.data) return null;
  return (
    <View>
      <Divider />
      <Toggle label="Favorite" detail="Shows in your notifications when it's on a menu" on={favorites.data.includes(dish.id)}
        onChange={(on) => setFavorite.mutate({ foodId: dish.id, on })} />
      <Divider />
      <Toggle label="Want to try" detail="Saved to your profile" on={wantToTry.data.includes(dish.id)}
        onChange={(on) => setWantToTry.mutate({ foodId: dish.id, on })} />
      <Divider />
    </View>
  );
}

function Toggle({ label, detail, on, onChange }: { label: string; detail: string; on: boolean; onChange: (on: boolean) => void }) {
  const colors = useColors();
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1 }}>
        <Txt>{label}</Txt>
        <Txt size="small" color="gray500">{detail}</Txt>
      </View>
      <Switch value={on} onValueChange={onChange} accessibilityLabel={label} accessibilityHint={detail} trackColor={{ true: colors.accent }} />
    </View>
  );
}

function RawMeat({ dish, menu, today }: { dish: MenuDish; menu: { hallSlug: HallSlug; menuTypeSlug: string }; today: string }) {
  const colors = useColors();
  const alerts = useRawMeatAlerts(today);
  const mine = useMyRawMeatReports(menu.hallSlug, today);
  const toggle = useToggleRawMeat(menu, today);
  const reported = mine.data?.includes(dish.id) ?? false;
  const count = countByDish((alerts.data ?? []).filter((alert) => alert.hallSlug === menu.hallSlug))[dish.id] ?? 0;
  return (
    <View style={{ gap: 8 }}>
      {count > 0 && (
        <View style={[styles.reports, { backgroundColor: colors.warningPanel }]}>
          <Icon name="warning" size={18} color={colors.disliked} strokeWidth={2} />
          <Txt size="small" weight="medium" color="disliked" style={{ flex: 1 }}>
            {count === 1 ? "1 person" : `${count} people`} reported raw meat in this dish today
          </Txt>
        </View>
      )}
      <Button label={reported ? "You reported raw meat · Undo" : "Report raw meat"} variant="secondary"
        disabled={toggle.isPending || !mine.data} onPress={() => toggle.mutate({ foodId: dish.id, on: !reported })} />
    </View>
  );
}

function Ingredients({ dish, hallSlug, date }: { dish: MenuDish; hallSlug: HallSlug; date: string }) {
  const details = useDishDetails(hallSlug, date, dish.id);
  if (details.data && !details.data.ingredients) return null;
  return (
    <View style={{ gap: 4 }}>
      <Txt size="small" weight="semibold" color="gray500" accessibilityRole="header">
        {details.data?.ingredientsLabel ?? "Ingredients"}
      </Txt>
      <Txt size="small" color="gray600">
        {details.data ? details.data.ingredients : details.isError ? "Couldn't load the ingredients." : "Loading…"}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  disclosure: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  note: { paddingBottom: 12 },
  reports: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, padding: 12 },
});
