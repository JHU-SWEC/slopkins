import { inviteCodeFrom } from "@slopkins/core/invites/code";
import * as Clipboard from "expo-clipboard";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logo } from "@/components/logo";
import { SignInButtons } from "@/components/sign-in-buttons";
import { Button, LinkText, Txt } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { SITE_URL } from "@/lib/env";
import { saveInvite } from "@/lib/invite";
import { signIn } from "@/lib/sign-in";
import { FONTS, useColors } from "@/lib/theme";

export default function SignIn() {
  const insets = useSafeAreaInsets();
  // Opened from a screen in the app ("Log in"), not on launch: show a way back.
  const cameFromApp = useLocalSearchParams().back === "1";

  return (
    <>
      <Stack.Screen options={{ headerShown: cameFromApp, title: "" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}
      >
        <Logo height={96} />
        <Txt color="gray500" style={styles.center}>
          <Txt weight="medium">{APP_NAME}</Txt> is a free app for Johns Hopkins students. Rank dining hall plates, check
          today&apos;s menus, and see what your friends are eating.
        </Txt>
        <View style={styles.buttons}>
          <SignInButtons
            onPress={async (provider) => {
              if (!(await signIn(provider))) return;
              if (cameFromApp) router.back();
              else router.replace("/feed");
            }}
          />
          <Txt size="small" color="gray500" style={styles.center}>
            Already use {APP_NAME} on the web? Continue with Google.
          </Txt>
        </View>
        <Invite />
        <Button label="Just browse the menus" variant="ghost" onPress={() => (cameFromApp ? router.dismissTo("/dining") : router.replace("/dining"))} />
        <View style={styles.legal}>
          <LinkText size="small" color="gray500" onPress={() => void WebBrowser.openBrowserAsync(`${SITE_URL}/privacy`)}>Privacy policy</LinkText>
          <LinkText size="small" color="gray500" onPress={() => void WebBrowser.openBrowserAsync(`${SITE_URL}/terms`)}>Terms</LinkText>
        </View>
      </ScrollView>
    </>
  );
}

/** For someone who installed the app before opening their friend's link. */
function Invite() {
  const colors = useColors();
  const [state, setState] = useState<"closed" | "open" | "saved">("closed");
  const [text, setText] = useState("");
  const [error, setError] = useState(false);

  async function use(value: string) {
    const code = inviteCodeFrom(value);
    setError(!code);
    if (!code) return;
    await saveInvite(code);
    setState("saved");
  }

  if (state === "saved") {
    return <Txt size="small" color="liked" accessibilityLiveRegion="polite" style={styles.center}>Invite added. Your friend gets the credit when you join.</Txt>;
  }
  if (state === "closed") {
    return <Button label="Have an invite link?" variant="ghost" onPress={() => setState("open")} />;
  }
  return (
    <View style={styles.buttons}>
      <TextInput
        accessibilityLabel="Invite link"
        placeholder="Paste your invite link"
        placeholderTextColor={colors.gray400}
        value={text}
        onChangeText={(value) => { setText(value); setError(false); }}
        onSubmitEditing={() => void use(text)}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="url"
        returnKeyType="done"
        style={[styles.input, { borderColor: colors.gray300, color: colors.foreground }]}
      />
      {error && <Txt size="small" color="disliked" accessibilityLiveRegion="polite">That isn&apos;t an invite link.</Txt>}
      <Button
        small
        variant="secondary"
        label={text ? "Use this invite" : "Paste"}
        onPress={async () => {
          const value = text || (await Clipboard.getStringAsync());
          setText(value);
          await use(value);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 20, paddingHorizontal: 32 },
  center: { textAlign: "center" },
  buttons: { alignSelf: "stretch", gap: 12, marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, fontSize: 16, fontFamily: FONTS.regular },
  legal: { flexDirection: "row", gap: 20, marginTop: 8 },
});
