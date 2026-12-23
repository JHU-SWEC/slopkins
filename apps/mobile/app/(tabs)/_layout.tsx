import { router } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { StyleSheet, View } from "react-native";
import { Icon, type IconName } from "@/components/icon";
import { IconButton } from "@/components/ui";
import { useColors } from "@/lib/theme";

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: "feed", title: "Home", icon: "home" },
  { name: "explore", title: "Explore", icon: "search" },
  { name: "dining", title: "Menus", icon: "menus" },
  { name: "profile", title: "Profile", icon: "person" },
];

// The website's four phone tabs, with the bell and settings at the top right.
export default function TabsLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShadowVisible: false,
        headerTitle: "",
        headerRight: HeaderButtons,
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.gray500,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.gray200, borderTopWidth: StyleSheet.hairlineWidth },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map(({ name, title, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarAccessibilityLabel: title,
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.icon}>
                <Icon name={icon} color={String(color)} />
                <View style={[styles.dot, { backgroundColor: focused ? color : "transparent" }]} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

function HeaderButtons() {
  const colors = useColors();
  return (
    <View style={styles.header}>
      <IconButton label="Notifications" onPress={() => router.push("/activity")}>
        <Icon name="bell" size={22} color={colors.gray700} strokeWidth={2} />
      </IconButton>
      <IconButton label="Settings" onPress={() => router.push("/settings")}>
        <Icon name="more" size={22} color={colors.gray700} strokeWidth={2} />
      </IconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: "center", gap: 3, paddingTop: 6 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  header: { flexDirection: "row", paddingRight: 8 },
});
