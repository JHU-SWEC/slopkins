import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import { PickUsername } from "@/components/pick-username";
import { PushListener } from "@/components/push-listener";
import { UpdateScreen } from "@/components/update-screen";
import { useForcedUpdate } from "@/lib/config";
import { createQueryClient } from "@/lib/query";
import { SessionProvider, useSession } from "@/lib/session";
import { FONTS, ThemeProvider, useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

export { ErrorBoundary } from "expo-router";
// A link straight to a post still has the tabs behind it to go back to.
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function RootLayout() {
  const [queries] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queries}>
      <SessionProvider>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

function App() {
  const { colors, dark } = useTheme();
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold });
  const session = useSession();
  const update = useForcedUpdate();
  const ready = (fontsLoaded || !!fontError) && session.status !== "loading";

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  const navigation = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.foreground, background: colors.background, card: colors.background,
        text: colors.foreground, border: colors.gray200, notification: colors.accent,
      },
    };
  }, [colors, dark]);

  if (!ready) return null; // the splash screen is still up
  if (update) return <UpdateScreen message={update} />;
  return (
    <NavigationTheme value={navigation}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: FONTS.medium },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Home" }} />
        <Stack.Screen name="sign-in" options={{ animation: "fade" }} />
        <Stack.Screen name="rank" options={{ presentation: "fullScreenModal", headerShown: false }} />
      </Stack>
      <PickUsername />
      <PushListener />
    </NavigationTheme>
  );
}
