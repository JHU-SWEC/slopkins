import { typedUsername, usernameProblem } from "@slopkins/core/profile/name-rules";
import {
  accountName, chooseUsername, getOnboardingProfile, hasChosenUsername, suggestUsername, type NewUser,
} from "@slopkins/core/profile/onboarding";
import type { User } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { messageOf, orThrow } from "@/lib/api";
import { success } from "@/lib/haptics";
import { forgetInvite, readInvite } from "@/lib/invite";
import { useSession } from "@/lib/session";
import { forgetAppleName, savedAppleName, signOut } from "@/lib/sign-in";
import { supabase } from "@/lib/supabase";
import { FONTS, useColors } from "@/lib/theme";
import { Button, Txt } from "./ui";

// An invite and Apple's name only matter until the account has its username.
const forgetSignUp = () => Promise.all([forgetAppleName(), forgetInvite()]);

/** The account and a username to suggest, or null if it already has one. */
async function findNewAccount(user: User): Promise<{ account: NewUser; suggestion: string } | null> {
  const { data: profile, error } = await getOnboardingProfile(supabase, user.id);
  if (error) throw error;
  if (!profile) throw new Error("No profile yet.");
  if (hasChosenUsername(profile)) {
    await forgetSignUp();
    return null;
  }
  const appleName = await savedAppleName(user);
  const account = { id: user.id, email: user.email, user_metadata: appleName ? { full_name: appleName } : user.user_metadata };
  return { account, suggestion: await suggestUsername(supabase, account) };
}

/**
 * Covers the app until a new account has picked its username, like /welcome on
 * the website. Checked at sign-in and on launch; if that fails (offline), again
 * on the next return to the app.
 */
export function PickUsername() {
  const { user } = useSession();
  const { data } = useQuery({
    queryKey: ["new-account", user?.id],
    queryFn: () => findNewAccount(user!),
    enabled: user !== null,
    staleTime: Infinity,
  });
  if (!user || !data) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}}>
      <Form key={user.id} {...data} />
    </Modal>
  );
}

function Form({ account, suggestion }: { account: NewUser; suggestion: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queries = useQueryClient();
  const [username, setUsername] = useState(suggestion);
  const problem = usernameProblem(username);
  const name = accountName(account);

  const save = useMutation({
    mutationFn: async () => orThrow(chooseUsername(supabase, account, username, await readInvite())),
    onSuccess: async () => {
      success();
      await forgetSignUp();
      // This account isn't new anymore, and everything else can show its name.
      queries.setQueryData(["new-account", account.id], null);
      void queries.invalidateQueries();
    },
  });

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Txt size="title" accessibilityRole="header" style={styles.center}>Pick a username</Txt>
      <Txt color="gray500" style={styles.center}>It&apos;s how friends find you on Slopkins. You can change it any time.</Txt>
      <View style={styles.field}>
        <View style={[styles.box, { borderColor: colors.gray300 }]}>
          <Txt color="gray500">@</Txt>
          <TextInput
            value={username}
            onChangeText={(text) => { setUsername(typedUsername(text)); save.reset(); }}
            onSubmitEditing={() => { if (!problem && !save.isPending) save.mutate(); }}
            accessibilityLabel="Username"
            maxLength={20}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            style={[styles.input, { color: colors.foreground }]}
          />
        </View>
        <Txt size="small" color={(username && problem) || save.error ? "danger" : "gray500"} accessibilityLiveRegion="polite">
          {problem ?? (save.error && messageOf(save.error)) ?? (name ? `You'll show up as ${name}, @${username}.` : `You'll show up as @${username}.`)}
        </Txt>
      </View>
      <Button label="Continue" busy={save.isPending} disabled={!!problem} onPress={() => save.mutate()} />
      {/* Someone who uses the website with Google, and tapped Apple here, can go back and switch. */}
      <Button label="Wrong account? Switch" variant="ghost" onPress={async () => { await signOut(); router.navigate("/sign-in"); }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", gap: 16, paddingHorizontal: 32 },
  center: { textAlign: "center" },
  field: { gap: 8, marginTop: 8 },
  box: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  input: { flex: 1, paddingVertical: 11, fontFamily: FONTS.regular, fontSize: 16 },
});
