import { shownName } from "@slopkins/core/profile/shared";
import type { Person } from "@slopkins/core/social/queries";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useFollow } from "@/lib/people";
import { useViewerId } from "@/lib/session";
import { Avatar, Button, Txt } from "./ui";

export const openProfile = (username: string) => router.push(`/u/${username}`);

/** "Follow", "Follow back" or "Following". */
export function FollowButton({ person, iFollow, followsMe }: { person: { id: string; username: string }; iFollow: boolean; followsMe: boolean }) {
  const viewer = useViewerId();
  const follow = useFollow(person.id);
  return (
    <Button
      small
      variant={iFollow ? "secondary" : "primary"}
      label={iFollow ? "Following" : followsMe ? "Follow back" : "Follow"}
      accessibilityLabel={`${iFollow ? "Unfollow" : "Follow"} @${person.username}`}
      onPress={() => (viewer ? follow.mutate(!iFollow) : router.push("/sign-in?back=1"))}
    />
  );
}

/** Someone in a list: photo, name, one quiet line, and what you can do on the right. */
export function PersonRow({ person, detail, right }: { person: Omit<Person, "iFollow" | "followsMe">; detail?: string; right?: React.ReactNode }) {
  const line = detail ?? person.detail ?? (person.display_name ? `@${person.username}` : null);
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={[shownName(person), line].filter(Boolean).join(", ")}
        onPress={() => openProfile(person.username)} style={({ pressed }) => [styles.person, pressed && { opacity: 0.6 }]}>
        <Avatar person={person} size={44} />
        <View style={{ flex: 1 }}>
          <Txt weight="medium">{shownName(person)}</Txt>
          {line && <Txt size="small" color="gray500">{line}</Txt>}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

export function FollowRow({ person }: { person: Person }) {
  const viewer = useViewerId();
  const handle = person.detail ?? (person.display_name ? `@${person.username}` : "");
  return (
    <PersonRow person={person}
      // When you don't follow back, the button already says so.
      detail={person.followsMe && person.iFollow ? [handle, "Follows you"].filter(Boolean).join(" · ") : undefined}
      right={person.id === viewer ? <Txt size="small" color="gray500">You</Txt>
        : <FollowButton person={person} iFollow={person.iFollow} followsMe={person.followsMe} />} />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  person: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
});
