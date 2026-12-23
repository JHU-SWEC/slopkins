import type { RawMeatAlert } from "@slopkins/core/dining/raw-meat";
import { getHall } from "@slopkins/core/halls";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { Txt } from "./ui";

/** The red box listing dishes people reported as raw. With `showHall`, each one opens its hall's menu. */
export function RawMeatAlerts({ alerts, title, showHall = false }: { alerts: RawMeatAlert[]; title: string; showHall?: boolean }) {
  const colors = useColors();
  if (alerts.length === 0) return null;
  return (
    <View style={[styles.box, { backgroundColor: colors.warningPanel, borderColor: colors.disliked }]}>
      <View style={styles.title}>
        <Icon name="warning" size={18} color={colors.disliked} strokeWidth={2} />
        <Txt weight="semibold" color="disliked" accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>
      </View>
      {alerts.map((alert) => {
        const tab = getHall(alert.hallSlug)?.menus.find((menu) => menu.menuTypeSlug === alert.menuTypeSlug)?.label;
        const where = [showHall && alert.hallName, tab].filter(Boolean).join(" · ");
        const count = alert.reportCount === 1 ? "1 report" : `${alert.reportCount} reports`;
        return (
          <Pressable
            key={`${alert.hallSlug}-${alert.menuTypeSlug}-${alert.foodId}`}
            disabled={!showHall}
            accessibilityRole={showHall ? "button" : "text"}
            onPress={() => router.push({ pathname: "/dining/[slug]", params: { slug: alert.hallSlug } })}
          >
            <Txt weight="medium">{alert.dishName}{!!where && <Txt color="gray600"> · {where}</Txt>}</Txt>
            <Txt size="small" color="gray500">{count} · last at {clockTime(alert.lastReportedAt)}</Txt>
          </Pressable>
        );
      })}
      <Txt size="small" color="gray500">
        Reported by students. If you&apos;re served raw meat, don&apos;t eat it and tell dining staff.
      </Txt>
    </View>
  );
}

/** "12:40 PM", Baltimore time. */
function clockTime(iso: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso));
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 10 },
  title: { flexDirection: "row", alignItems: "center", gap: 8 },
});
