import { CONTACT_EMAIL } from "@slopkins/core/contact";
import { router, Stack } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Switch } from "react-native";
import { SettingGroup, SettingRow } from "@/components/setting-row";
import { LinkText, Txt } from "@/components/ui";
import { tell } from "@/lib/alerts";
import { APP_NAME, APP_VERSION } from "@/lib/config";
import { SITE_URL } from "@/lib/env";
import { useLogins, useReloadLogins } from "@/lib/logins";
import { useAskForPush, useChangePushSettings, usePushPermission, usePushSettings, type PushSettings } from "@/lib/push";
import { useViewerId } from "@/lib/session";
import { linkLogin, PROVIDER_NAMES, SignInError, signOut, type Provider } from "@/lib/sign-in";
import { useColors, useTheme } from "@/lib/theme";

const THEMES = [["system", "Same as this phone"], ["light", "Light"], ["dark", "Dark"]] as const;
const openPage = (path: string) => void WebBrowser.openBrowserAsync(`${SITE_URL}${path}`);

async function emailTeam() {
  try {
    await Linking.openURL(`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} for iPhone ${APP_VERSION}`)}`);
  } catch {
    tell("Email the team", `No mail app is set up on this phone. Write to ${CONTACT_EMAIL}.`);
  }
}

export default function Settings() {
  const viewer = useViewerId();
  const { choice, setChoice } = useTheme();
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    try {
      await signOut();
      router.dismissTo("/feed");
    } finally {
      setLeaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "Settings" }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <SettingGroup title="Appearance">
          {THEMES.map(([value, label]) => (
            <SettingRow key={value} label={label} selected={choice === value} onPress={() => setChoice(value)} />
          ))}
        </SettingGroup>
        {viewer && <Push />}
        {viewer && <Logins />}
        {viewer && (
          <SettingGroup title="Privacy">
            <SettingRow label="Blocked people" onPress={() => router.push("/settings/blocked")} />
          </SettingGroup>
        )}
        <SettingGroup title="About">
          <SettingRow label="Email the team" value={CONTACT_EMAIL} onPress={() => void emailTeam()} />
          <SettingRow label="Privacy policy" onPress={() => openPage("/privacy")} />
          <SettingRow label="Terms" onPress={() => openPage("/terms")} />
          <SettingRow label="Version" value={APP_VERSION} />
        </SettingGroup>
        <SettingGroup title="Account">
          {viewer ? (
            <>
              <SettingRow label={leaving ? "Logging out…" : "Log out"} onPress={leaving ? undefined : () => void leave()} />
              <SettingRow label="Delete account" danger onPress={() => router.push("/settings/delete-account")} />
            </>
          ) : <SettingRow label="Log in" onPress={() => router.push("/sign-in?back=1")} />}
        </SettingGroup>
      </ScrollView>
    </>
  );
}

const PUSHES: [keyof PushSettings, string][] = [
  ["comments", "Comments, replies and mentions"], ["tags", "Tags"], ["follows", "New followers"], ["likes", "Likes and bookmarks"],
];

function Push() {
  const colors = useColors();
  const { data: permission } = usePushPermission();
  const ask = useAskForPush();
  const settings = usePushSettings();
  const change = useChangePushSettings();
  if (!permission) return null;
  if (permission !== "on") {
    return (
      <SettingGroup title="Notifications" note={permission === "off" ? "Notifications for Slopkins are off in your iPhone's settings." : undefined}>
        <SettingRow label="Turn on notifications" onPress={() => (permission === "ask" ? ask.mutate() : void Linking.openSettings())} />
      </SettingGroup>
    );
  }
  return (
    <SettingGroup title="Notifications" note="On every phone where you're logged in.">
      {settings.isError
        ? <SettingRow label="Couldn't load these. Try again" onPress={() => void settings.refetch()} />
        : PUSHES.map(([key, label]) => (
            <SettingRow key={key} label={label} right={
              <Switch accessibilityLabel={label} disabled={!settings.data} value={settings.data?.[key] ?? false}
                onValueChange={(on) => change.mutate({ [key]: on })} trackColor={{ true: colors.accent }} />} />
          ))}
    </SettingGroup>
  );
}

function Logins() {
  const colors = useColors();
  const { data: logins, isError, refetch } = useLogins();
  const reload = useReloadLogins();
  const [adding, setAdding] = useState<Provider | null>(null);

  async function add(provider: Provider) {
    setAdding(provider);
    try {
      if (await linkLogin(provider)) await reload();
    } catch (error) {
      tell(error instanceof SignInError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setAdding(null);
    }
  }

  return (
    <SettingGroup title="Logins" note="Add a second login to reach this same account either way, here and on the website.">
      {(["apple", "google"] as const).map((provider) => (
        <SettingRow key={provider} label={PROVIDER_NAMES[provider]} right={
          isError ? <LinkText size="small" color="gray500" onPress={() => void refetch()}>Couldn&apos;t check. Retry</LinkText>
            : !logins || adding === provider ? <ActivityIndicator color={colors.gray500} />
            : logins.includes(provider) ? <Txt size="small" color="gray500">Added</Txt>
            : <LinkText size="small" weight="semibold" accessibilityRole="button" accessibilityLabel={`Add ${PROVIDER_NAMES[provider]}`}
                onPress={() => adding === null && void add(provider)}>Add</LinkText>} />
      ))}
    </SettingGroup>
  );
}
