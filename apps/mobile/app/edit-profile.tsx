import { nameProblem } from "@slopkins/core/profile/name-rules";
import {
  BIO_LIMIT, DISPLAY_NAME_LIMIT, GRADES, isPlaceholderUsername, MAJOR_LIMIT, USERNAME_PATTERN,
} from "@slopkins/core/profile/shared";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import type { ProfileData } from "@/components/profile/header";
import { Avatar, Button, Empty, LinkText, Loading, LoadError, Txt } from "@/components/ui";
import { choose, tell } from "@/lib/alerts";
import { messageOf } from "@/lib/api";
import { choosePhoto, takePhoto, uploadAvatar, type PickedPhoto } from "@/lib/photo";
import { useProfile, useSaveProfile } from "@/lib/profile";
import { useViewerId } from "@/lib/session";
import { FONTS, useColors } from "@/lib/theme";

export default function EditProfile() {
  const viewer = useViewerId();
  return (
    <>
      <Stack.Screen options={{ title: "Edit profile" }} />
      {viewer ? <Load viewer={viewer} /> : <Empty action="Log in" onAction={() => router.push("/sign-in?back=1")}>Log in to edit your profile.</Empty>}
    </>
  );
}

function Load({ viewer }: { viewer: string }) {
  const query = useProfile({ id: viewer });
  if (query.data) return <Form data={query.data} />;
  if (query.isPending) return <Loading />;
  return <LoadError message={messageOf(query.error, "Couldn't load your profile.")} onRetry={() => void query.refetch()} />;
}

const SQUARE = { allowsEditing: true, aspect: [1, 1] as [number, number] };

function Form({ data: { profile } }: { data: ProfileData }) {
  const colors = useColors();
  const [avatarPath, setAvatarPath] = useState(profile.avatar_url ?? "");
  const [uploading, setUploading] = useState(false);
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [username, setUsername] = useState(isPlaceholderUsername(profile.username) ? "" : profile.username);
  const [grade, setGrade] = useState(profile.grade ?? "");
  const [major, setMajor] = useState(profile.major ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const save = useSaveProfile();

  // Checked while typing, so nobody finds out only after Save.
  const nameHint = nameProblem(displayName, "display name");
  const usernameHint = nameProblem(username, "username")
    ?? (USERNAME_PATTERN.test(username) ? null : "3–20 characters: lowercase letters, numbers, and _.");

  async function pick(from: (options: typeof SQUARE) => Promise<PickedPhoto | null>) {
    const photo = await from(SQUARE).catch(() => null);
    if (!photo) return;
    setUploading(true);
    try {
      setAvatarPath(await uploadAvatar(photo, profile.id));
    } catch {
      tell("Couldn't upload that photo", "Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  }
  const changePhoto = () => choose([
    { label: "Take photo", onPress: () => void pick(takePhoto) },
    { label: "Choose photo", onPress: () => void pick(choosePhoto) },
    ...(avatarPath ? [{ label: "Remove photo", destructive: true, onPress: () => setAvatarPath("") }] : []),
  ]);
  const pickGrade = () => choose([
    ...GRADES.map((label) => ({ label, onPress: () => setGrade(label) })),
    { label: "Prefer not to say", onPress: () => setGrade("") },
  ]);

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
      <View style={styles.photo}>
        <Avatar person={{ username: username || "?", display_name: displayName, avatar_url: avatarPath || null }} size={96} />
        {uploading ? <ActivityIndicator color={colors.gray500} accessibilityLabel="Uploading" />
          : <LinkText size="small" accessibilityRole="button" onPress={changePhoto}>{avatarPath ? "Change photo" : "Add photo"}</LinkText>}
      </View>
      <Field label="Name" value={displayName} onChangeText={setDisplayName} maxLength={DISPLAY_NAME_LIMIT} autoComplete="name" hint={nameHint} />
      <Field label="Username" value={username} onChangeText={(text) => setUsername(text.toLowerCase().replace(/\s/g, ""))} maxLength={20}
        autoCapitalize="none" autoCorrect={false} autoComplete="off" hint={usernameHint} />
      <View style={{ gap: 4 }}>
        <Txt size="small" weight="medium" color="gray500">Grade</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={`Grade, ${grade || "not set"}`} onPress={pickGrade}
          style={[styles.input, { borderColor: colors.gray300, justifyContent: "center" }]}>
          <Txt color={grade ? "foreground" : "gray500"}>{grade || "Prefer not to say"}</Txt>
        </Pressable>
      </View>
      <Field label="Major" value={major} onChangeText={setMajor} maxLength={MAJOR_LIMIT} placeholder="e.g. Computer Science" />
      <Field label="Bio" value={bio} onChangeText={setBio} maxLength={BIO_LIMIT} multiline placeholder="Favorite dining hall? Hottest food take?" />
      {save.error && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{messageOf(save.error)}</Txt>}
      <Button label="Save" busy={save.isPending} disabled={uploading || !!nameHint || !!usernameHint || !displayName.trim()}
        onPress={() => save.mutate({ username, displayName, avatarPath, details: { grade, major, bio } }, { onSuccess: () => router.back() })} />
    </ScrollView>
  );
}

function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string | null }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Txt size="small" weight="medium" color="gray500">{label}</Txt>
      <TextInput accessibilityLabel={label} accessibilityHint={hint ?? undefined} placeholderTextColor={colors.gray500} {...props}
        style={[styles.input, props.multiline && styles.tall, { borderColor: colors.gray300, color: colors.foreground }]} />
      {hint && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{hint}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 20 },
  photo: { alignItems: "center", gap: 10 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontFamily: FONTS.regular, fontSize: 16 },
  tall: { minHeight: 96, textAlignVertical: "top" },
});
