import { router, Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput } from "react-native";
import { SignInButtons } from "@/components/sign-in-buttons";
import { Button, Empty, Loading, LoadError, Txt } from "@/components/ui";
import { tell } from "@/lib/alerts";
import { api, messageOf } from "@/lib/api";
import { useLogins } from "@/lib/logins";
import { useMe } from "@/lib/me";
import { forgetEverything } from "@/lib/saved";
import { signIn, signOut, type Provider } from "@/lib/sign-in";
import { FONTS, useColors } from "@/lib/theme";

/** Who is being deleted, fixed when the screen opens: signing in again can change who is signed in. */
type Target = { id: string; username: string };

// What will be lost, then your username, then a fresh sign-in, then the button.
export default function DeleteAccount() {
  const me = useMe();
  const [target, setTarget] = useState<Target | null>(null);
  if (!target && me.data) setTarget({ id: me.data.id, username: me.data.username });
  return (
    <>
      <Stack.Screen options={{ title: "Delete account" }} />
      {target ? <Steps target={target} />
        : me.isError ? <LoadError message={messageOf(me.error, "Couldn't load your account.")} onRetry={() => void me.refetch()} />
        : me.isPending && me.fetchStatus !== "idle" ? <Loading />
        : <Empty action="Log in" onAction={() => router.push("/sign-in?back=1")}>Log in to delete your account.</Empty>}
    </>
  );
}

function Steps({ target }: { target: Target }) {
  const colors = useColors();
  const logins = useLogins();
  const [providers, setProviders] = useState<Provider[]>();
  if (!providers && logins.data) setProviders(logins.data.length ? logins.data : ["apple", "google"]);
  const [typed, setTyped] = useState("");
  const [signedIn, setSignedIn] = useState<{ appleCode?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().replace(/^@/, "").toLowerCase() === target.username.toLowerCase();

  async function signInAgain(provider: Provider) {
    setError(null);
    const result = await signIn(provider, { chooseAccount: true });
    if (!result) return;
    if (result.userId !== target.id) {
      // They're now signed in to the other account, so what the first one kept here goes.
      await forgetEverything();
      router.dismissTo("/feed");
      tell("That's a different account", `You signed in to an account that isn't @${target.username}. Nothing was deleted.`);
      return;
    }
    setSignedIn({ appleCode: result.appleCode });
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/account", { method: "DELETE", body: { appleCode: signedIn?.appleCode } });
    } catch (problem) {
      // Apple's code works once, so another try starts with signing in again.
      setSignedIn(null);
      setError(messageOf(problem));
      setBusy(false);
      return;
    }
    await signOut();
    router.dismissTo("/feed");
    router.replace("/sign-in");
    tell("Your account is deleted", "Your posts, photos and everything else in it are gone.");
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Txt>
        This deletes <Txt weight="semibold">@{target.username}</Txt> for good: your posts and photos, rankings, comments, likes,
        follows, saved dishes and profile. It can&apos;t be undone, and nobody can get it back for you.
      </Txt>
      <Txt size="small" color="gray500">Reports and feedback you sent stay with the Slopkins team, without your name on them.</Txt>
      {signedIn ? (
        <Button variant="danger" label="Delete my account" busy={busy} onPress={() => void remove()} />
      ) : (
        <>
          <Txt size="small" color="gray500">Type <Txt size="small" weight="semibold">{target.username}</Txt> to continue</Txt>
          <TextInput accessibilityLabel={`Type ${target.username} to continue`} value={typed} onChangeText={setTyped}
            autoCapitalize="none" autoCorrect={false} autoComplete="off"
            style={[styles.input, { borderColor: colors.gray300, color: colors.foreground }]} />
          {matches && (providers ? (
            <>
              <Txt size="small" color="gray500">Now sign in again, so we know it&apos;s you.</Txt>
              <SignInButtons providers={providers} onPress={signInAgain} />
            </>
          ) : logins.isError
            ? <LoadError message={messageOf(logins.error, "Couldn't check your logins.")} onRetry={() => void logins.refetch()} />
            : <Loading />)}
        </>
      )}
      {error && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{error}</Txt>}
      <Button variant="ghost" label={signedIn ? "Keep my account" : "Cancel"} disabled={busy} onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, fontSize: 16, fontFamily: FONTS.regular },
});
