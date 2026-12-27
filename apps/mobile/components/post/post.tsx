import { timeAgo } from "@slopkins/core/activity/time";
import { plateTitle, titleNamesEvery } from "@slopkins/core/feed/plate-title";
import type { FeedPost, TaggedPerson } from "@slopkins/core/feed/queries";
import { mealWhen } from "@slopkins/core/feed/text";
import { placeName } from "@slopkins/core/halls";
import { shownName } from "@slopkins/core/profile/shared";
import { Image } from "expo-image";
import { Link, router } from "expo-router";
import { memo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { choose, confirm } from "@/lib/alerts";
import { confirmBlock, useBlock } from "@/lib/people";
import { photoUrl } from "@/lib/photo";
import { patchPost, useDeletePost, useTogglePost } from "@/lib/posts";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { useQueryClient } from "@tanstack/react-query";
import { Icon, type IconName } from "../icon";
import { openProfile } from "../person-row";
import { ReportSheet } from "../report-sheet";
import { Avatar, IconButton, Score, Txt } from "../ui";
import { EditPost } from "./edit-post";

/**
 * One logged meal: who, where, photo, dishes and score, then likes, comments
 * and saves. A list shows its last two comments and opens the post for the
 * rest; the post's own page passes `onComment` and shows them all itself. A
 * text post has no hall, dishes, score or saves.
 */
export const Post = memo(function Post({ post, now, onComment }: { post: FeedPost; now: number; onComment?: () => void }) {
  const colors = useColors();
  const viewer = useViewerId();
  const [allItems, setAllItems] = useState(false);
  const { person, hall, dishes } = post;
  const name = shownName(person);
  const isNote = post.kind === "note";
  const place = hall ? placeName(hall.slug, dishes.map((dish) => dish.source?.tab), hall.name) : "A dining hall";
  const when = mealWhen(post, now);
  const title = post.customTitle || (dishes.length > 0 ? plateTitle(dishes, post.meal) : null);
  const openPost = (write = false) => router.push({ pathname: "/post/[id]", params: { id: post.id, ...(write && { write: 1 }) } });

  return (
    <View style={styles.post}>
      <Pressable accessible={false} onPress={() => openProfile(person.username)}><Avatar person={person} /></Pressable>
      <View style={styles.content}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Txt>
              <Txt weight="medium" accessibilityRole="link" onPress={() => openProfile(person.username)}>{name}</Txt>
              {!!post.tagged?.length && <With people={post.tagged} />}
            </Txt>
            <Txt size="small" color="gray500">
              {!isNote && (hall ? <Link href={`/dining/${hall.slug}`}>{place}</Link> : place)}
              {when && ` · ${when}`}{!isNote && " · "}{timeAgo(post.at, now)}
            </Txt>
          </View>
          {post.ranking && <Score score={post.ranking.score} sentiment={post.ranking.sentiment} size={24} />}
        </View>

        {isNote && post.caption && <Txt style={styles.note}>{post.caption}</Txt>}
        {post.photoPath && (
          <Image source={photoUrl(post.photoPath)} recyclingKey={post.photoPath} contentFit="cover" transition={150}
            accessible accessibilityLabel={isNote ? `${name}'s photo` : `${name}'s meal${hall ? ` at ${place}` : ""}`}
            style={[styles.photo, { backgroundColor: colors.gray100 }]} />
        )}

        {title && <Txt style={styles.title}>{title}</Txt>}
        {/* The full list, only when the title leaves dishes out. */}
        {title && !titleNamesEvery(dishes, title) && (
          <View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: allItems }} hitSlop={8}
              onPress={() => setAllItems(!allItems)} style={styles.allItems}>
              <Txt size="small" color="gray500">All items</Txt>
              <View style={allItems && { transform: [{ rotate: "180deg" }] }}><Icon name="down" size={13} color={colors.gray500} /></View>
            </Pressable>
            {allItems && dishes.map((dish) => <Txt key={dish.id} size="small" color="gray600" style={{ paddingTop: 4 }}>{dish.name}</Txt>)}
          </View>
        )}
        {!isNote && post.caption && <Txt color="gray600" style={styles.caption}>{post.caption}</Txt>}

        {viewer && <Actions post={post} mine={person.id === viewer} onComment={onComment ?? (() => openPost(true))} />}
        {viewer && !onComment && <LastComments post={post} onOpen={() => openPost()} />}
      </View>
    </View>
  );
});

/** " with Sam and Alex" after the poster's name. Past three names, "and 2 others". */
function With({ people }: { people: TaggedPerson[] }) {
  const shown = people.length > 3 ? people.slice(0, 2) : people;
  const others = people.length - shown.length;
  return (
    <Txt color="gray500">
      {" with "}
      {shown.map((person, index) => (
        <Txt key={person.id} color="gray500">
          {index > 0 && (index === shown.length - 1 && !others ? " and " : ", ")}
          <Txt weight="medium" accessibilityRole="link" onPress={() => openProfile(person.username)}>{shownName(person)}</Txt>
        </Txt>
      ))}
      {others > 0 && ` and ${others} others`}
    </Txt>
  );
}

function Actions({ post, mine, onComment }: { post: FeedPost; mine: boolean; onComment: () => void }) {
  const colors = useColors();
  const queries = useQueryClient();
  const like = useTogglePost("like", post.id);
  const save = useTogglePost("save", post.id);
  const remove = useDeletePost(post.id);
  const block = useBlock();
  const [sheet, setSheet] = useState<"edit" | "report" | null>(null);
  const comments = post.commentCount ?? post.comments.length;

  const menu = () => choose(mine
    ? [
        { label: "Edit post", onPress: () => setSheet("edit") },
        {
          label: "Delete post", destructive: true, onPress: async () => {
            if (await confirm("Delete this post?", "It won't show on the feed anymore.", "Delete")) remove.mutate();
          },
        },
      ]
    : [
        { label: "Report post", destructive: true, onPress: () => setSheet("report") },
        {
          label: `Block @${post.person.username}`, onPress: async () => {
            if (await confirmBlock(post.person.username)) block.mutate({ id: post.person.id, block: true });
          },
        },
      ]);

  return (
    <View style={styles.actions}>
      <Action icon="heart" count={post.likes} label={post.likedByMe ? "Unlike" : "Like"} noun="like"
        color={post.likedByMe ? "#e0245e" : undefined} onPress={() => like.mutate(!post.likedByMe)} />
      <Action icon="comment" count={comments} label="Add a comment" noun="comment" onPress={onComment} />
      <IconButton label="Post options" onPress={menu}><Icon name="dots" size={22} color={colors.gray500} /></IconButton>
      <View style={{ flex: 1 }} />
      {/* You can't save a text post, or your own post: yours only says how many people did. */}
      {post.kind !== "note" && (!mine || post.saves > 0) && (
        <Action icon="bookmark" count={post.saves} noun="save" disabled={mine}
          label={mine ? "Saved" : post.savedByMe ? "Remove from Want to Try" : "Save plate to Want to Try"}
          color={post.savedByMe ? colors.accent : undefined} onPress={() => save.mutate(!post.savedByMe)} />
      )}
      {mine
        ? <EditPost post={post} open={sheet === "edit"} onClose={() => setSheet(null)} />
        : <ReportSheet target={{ kind: "post", id: post.id }} person={post.person} open={sheet === "report"}
            onClose={() => setSheet(null)} onReported={() => patchPost(queries, post.id, () => null)} />}
    </View>
  );
}

/** An icon with its count beside it. A `color` fills it in: you did this. */
function Action({ icon, count, label, noun, color, disabled, onPress }: {
  icon: IconName; count: number; label: string; noun: string; color?: string; disabled?: boolean; onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={disabled ? "text" : "button"}
      accessibilityLabel={count > 0 ? `${label}, ${count} ${noun}${count === 1 ? "" : "s"}` : label}
      accessibilityState={{ selected: !!color }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.5 }]}
    >
      <Icon name={icon} size={22} color={color ?? colors.gray500} fill={color ?? "none"} />
      {count > 0 && <Txt size="small" color="gray500" style={{ fontVariant: ["tabular-nums"] }}>{count}</Txt>}
    </Pressable>
  );
}

const PREVIEW = 2;

function LastComments({ post, onOpen }: { post: FeedPost; onOpen: () => void }) {
  const comments = post.comments.filter((comment) => comment.parentId === null).slice(-PREVIEW);
  const total = post.commentCount ?? post.comments.length;
  if (comments.length === 0) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens the post" onPress={onOpen} style={{ gap: 4 }}>
      {total > comments.length && <Txt size="small" color="gray500">View all {total} comments</Txt>}
      {comments.map((comment) => (
        <Txt key={comment.id} size="small" color="gray700" numberOfLines={2}>
          <Txt size="small" weight="medium">{shownName(comment.person)}</Txt> {comment.body}
        </Txt>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  post: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 20 },
  content: { flex: 1, gap: 8 },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  photo: { width: "100%", maxWidth: 400, aspectRatio: 1, borderRadius: 14, marginTop: 6 },
  title: { fontSize: 19, lineHeight: 23, letterSpacing: -0.2, marginTop: 2 },
  allItems: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  note: { fontSize: 16, lineHeight: 24 },
  caption: { fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12, marginLeft: -8 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 44, minHeight: 44, paddingHorizontal: 8 },
});
