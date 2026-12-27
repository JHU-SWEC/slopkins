import { isPlaceholderUsername, shownName } from "@slopkins/core/profile/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Share, StyleSheet, View } from "react-native";
import { choose } from "@/lib/alerts";
import { SITE_URL } from "@/lib/env";
import { confirmBlock, useBlock } from "@/lib/people";
import type { useProfile } from "@/lib/profile";
import { useColors } from "@/lib/theme";
import { Icon } from "../icon";
import { FollowButton } from "../person-row";
import { ReportSheet } from "../report-sheet";
import { Avatar, Button, IconButton, Txt } from "../ui";
import { Badges } from "./badges";

export type ProfileData = NonNullable<ReturnType<typeof useProfile>["data"]>;

/** Photo, name, bio, counts, and Edit (yours) or Follow (anyone else's). */
export function ProfileHeader({ data, isOwner, signedIn }: { data: ProfileData; isOwner: boolean; signedIn: boolean }) {
  const { profile, plates, followers, following, iFollow, followsMe, iBlocked } = data;
  const block = useBlock();
  const line = [profile.display_name && `@${profile.username}`, profile.grade, profile.major, !isOwner && followsMe && iFollow && "Follows you"];
  const follows = (kind: "followers" | "following") => router.push(`/u/${profile.username}/${kind}`);
  return (
    <View style={styles.header}>
      {isOwner && isPlaceholderUsername(profile.username) && (
        <Button small variant="secondary" label="Finish your profile: pick your username" onPress={() => router.push("/edit-profile")} />
      )}
      <View style={styles.top}>
        <Avatar person={profile} size={80} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size="title" weight="medium" accessibilityRole="header" numberOfLines={2} style={{ fontSize: 26, lineHeight: 30 }}>{shownName(profile)}</Txt>
          <Txt size="small" color="gray500">{line.filter(Boolean).join(" · ")}</Txt>
          {profile.is_developer && <Txt size="tiny" weight="medium" color="accent">Slopkins developer</Txt>}
        </View>
      </View>
      {!!profile.bio && <Txt size="small" color="gray700">{profile.bio}</Txt>}
      <View style={styles.stats}>
        <Stat value={plates} label={plates === 1 ? "plate" : "plates"} />
        <Stat value={followers} label={followers === 1 ? "follower" : "followers"} onPress={() => follows("followers")} />
        <Stat value={following} label="following" onPress={() => follows("following")} />
      </View>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          {isOwner ? <Button small variant="secondary" label="Edit profile" onPress={() => router.push("/edit-profile")} />
            : iBlocked ? <Button small variant="secondary" label="Unblock" busy={block.isPending} onPress={() => block.mutate({ id: profile.id, block: false })} />
            : <FollowButton person={profile} iFollow={iFollow} followsMe={followsMe} />}
        </View>
        <View style={{ flex: 1 }}>
          <Button small variant="secondary" label="Share" accessibilityLabel="Share profile"
            onPress={() => void Share.share({ url: `${SITE_URL}/u/${profile.username}` }).catch(() => {})} />
        </View>
        {!isOwner && signedIn && <More data={data} />}
      </View>
      {iBlocked && (
        <Txt size="small" color="gray500">
          You blocked @{profile.username}. You won&apos;t see each other&apos;s posts or comments, and they can&apos;t see your profile.
        </Txt>
      )}
      <Badges id={profile.id} isOwner={isOwner} />
    </View>
  );
}

/** Report, and Block or Unblock. */
function More({ data: { profile, iBlocked } }: { data: ProfileData }) {
  const colors = useColors();
  const block = useBlock();
  const [reporting, setReporting] = useState(false);
  const menu = () => choose([
    { label: "Report profile", destructive: true, onPress: () => setReporting(true) },
    iBlocked
      ? { label: `Unblock @${profile.username}`, onPress: () => block.mutate({ id: profile.id, block: false }) }
      : {
          label: `Block @${profile.username}`, onPress: async () => {
            if (await confirmBlock(profile.username)) block.mutate({ id: profile.id, block: true });
          },
        },
  ]);
  return (
    <>
      <IconButton label="More options for this profile" onPress={menu}><Icon name="dots" size={22} color={colors.gray500} /></IconButton>
      <ReportSheet target={{ kind: "profile", id: profile.id }} person={profile} open={reporting} alreadyBlocked={iBlocked}
        onClose={() => setReporting(false)} />
    </>
  );
}

function Stat({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <Pressable accessible accessibilityRole={onPress ? "button" : "text"} disabled={!onPress} onPress={onPress} hitSlop={8}>
      <Txt size="small" color="gray500"><Txt size="small" weight="semibold">{value}</Txt> {label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 16 },
  stats: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, rowGap: 6 },
  buttons: { flexDirection: "row", alignItems: "center", gap: 10 },
});
