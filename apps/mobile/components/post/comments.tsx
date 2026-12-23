import { timeAgo } from "@slopkins/core/activity/time";
import type { FeedComment, FeedPost } from "@slopkins/core/feed/queries";
import { splitMentions } from "@slopkins/core/feed/text";
import { shownName } from "@slopkins/core/profile/shared";
import { router } from "expo-router";
import { useEffect, useState, type ComponentRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { confirm } from "@/lib/alerts";
import { useComments, useDeleteComment, useForgetComment, useLikeComment, useReplies } from "@/lib/posts";
import { useViewerId } from "@/lib/session";
import { useColors } from "@/lib/theme";
import { Icon } from "../icon";
import { ReportSheet } from "../report-sheet";
import { Avatar, Txt } from "../ui";

/** The comment a notification was about, with the thread it's in. */
export type Focus = { root: FeedComment; reply: FeedComment | null } | null;

type RowProps = {
  post: FeedPost;
  now: number;
  onReply: (comment: FeedComment) => void;
  /** Lights up a moment, then fades. */
  flashId: number | null;
  /** Called with the row once it's laid out, to scroll to it. */
  onFlashRow: (row: ComponentRef<typeof View>) => void;
};

const byTime = (a: FeedComment, b: FeedComment) => a.at.localeCompare(b.at) || a.id - b.id;
const unique = (comments: FeedComment[]) => [...new Map(comments.map((item) => [item.id, item])).values()].sort(byTime);

/** A post's comments, oldest first, with replies folded under each. */
export function Comments({ focus, openThread, ...row }: RowProps & {
  focus: Focus;
  /** The thread you just replied in. */
  openThread: number | null;
}) {
  const list = useComments(row.post);
  // A deleted or reported comment is dropped from the list; the notified one was never in it.
  const [focused] = useState(focus);
  const known = list.data?.pages.flatMap((page) => page.items) ?? [];
  const comments = unique([...(focused && row.flashId !== null ? [focused.root] : []), ...known]);
  return (
    <View style={{ gap: 14 }}>
      {(list.hasNextPage || list.isError) && (
        <More label={list.isError ? "Couldn't load comments. Try again" : "View older comments"} busy={list.isFetching}
          onPress={() => void (list.hasNextPage ? list.fetchNextPage() : list.refetch())} />
      )}
      {comments.map((comment) => (
        <Thread key={comment.id} {...row} flashId={list.isPlaceholderData ? null : row.flashId} comment={comment} opened={openThread === comment.id}
          focusedReply={focused?.root.id === comment.id ? focused.reply : null} />
      ))}
    </View>
  );
}

function Thread({ comment, focusedReply, opened, ...row }: RowProps & { comment: FeedComment; focusedReply: FeedComment | null; opened: boolean }) {
  const [open, setOpen] = useState(focusedReply !== null);
  const [wasOpened, setWasOpened] = useState(opened);
  if (opened !== wasOpened) { // you just replied here: show it
    setWasOpened(opened);
    if (opened) setOpen(true);
  }
  const count = comment.replyCount ?? 0;
  const replies = useReplies(row.post.id, comment.id, open && count > 0);
  const loaded = replies.data?.pages.flatMap((page) => page.items) ?? [];
  const shown = unique([...(focusedReply && !replies.data ? [focusedReply] : []), ...loaded]);
  return (
    <View>
      <CommentRow {...row} comment={comment} />
      {(count > 0 || shown.length > 0) && (
        <View style={styles.replies}>
          {open && replies.hasNextPage && <More label="View older replies" busy={replies.isFetchingNextPage} onPress={() => void replies.fetchNextPage()} />}
          {open && shown.map((reply) => <CommentRow key={reply.id} {...row} comment={reply} />)}
          <More busy={open && replies.isLoading} onPress={() => (open && replies.isError ? void replies.refetch() : setOpen(!open))}
            label={open && replies.isError ? "Couldn't load replies. Try again" : open ? "Hide replies" : `View ${count} ${count === 1 ? "reply" : "replies"}`} />
        </View>
      )}
    </View>
  );
}

function CommentRow({ post, comment, now, onReply, flashId, onFlashRow }: RowProps & { comment: FeedComment }) {
  const colors = useColors();
  const viewer = useViewerId();
  const like = useLikeComment(post.id, comment.id);
  const remove = useDeleteComment(post.id);
  const forget = useForgetComment(post.id);
  const [reporting, setReporting] = useState(false);
  const { person } = comment;
  const mine = person.id === viewer;
  const [row, setRow] = useState<ComponentRef<typeof View> | null>(null);
  const flash = flashId === comment.id;
  useEffect(() => {
    if (flash && row) onFlashRow(row);
  }, [flash, row, onFlashRow]);
  const openPerson = () => router.push(`/u/${person.username}`);
  const askDelete = async () => {
    const replies = comment.replyCount ?? 0;
    if (await confirm("Delete this comment?", replies > 0 ? "Its replies go too." : "This can't be undone.", "Delete")) remove.mutate(comment);
  };

  return (
    <View ref={setRow} collapsable={false}
      style={[styles.row, flash && { backgroundColor: colors.panel }, remove.isPending && { opacity: 0.5 }]}>
      <Pressable accessible={false} onPress={openPerson}><Avatar person={person} size={30} /></Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={styles.body}>
          <Txt weight="medium" style={styles.body} accessibilityRole="link" onPress={openPerson}>{shownName(person)}</Txt>{" "}
          {splitMentions(comment.body, comment.mentions ?? []).map(({ text, username }, index) => username
            ? <Txt key={index} weight="medium" color="accent" style={styles.body} accessibilityRole="link" onPress={() => router.push(`/u/${username}`)}>{text}</Txt>
            : text)}
        </Txt>
        <View style={styles.tools}>
          <Txt size="tiny" color="gray500">{timeAgo(comment.at, now)}</Txt>
          <Tool label="Reply" onPress={() => onReply(comment)} />
          {(mine || post.person.id === viewer) && <Tool label="Delete" onPress={askDelete} />}
          {!mine && <Tool label="Report" onPress={() => setReporting(true)} />}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: comment.likedByMe }} hitSlop={8}
        accessibilityLabel={`${comment.likedByMe ? "Unlike" : "Like"} comment${comment.likes > 0 ? `, ${comment.likes} ${comment.likes === 1 ? "like" : "likes"}` : ""}`}
        onPress={() => like.mutate(!comment.likedByMe)} style={styles.like}>
        {comment.likes > 0 && <Txt size="tiny" color="gray500">{comment.likes}</Txt>}
        <Icon name="heart" size={15} color={comment.likedByMe ? "#e0245e" : colors.gray400} fill={comment.likedByMe ? "#e0245e" : "none"} strokeWidth={2} />
      </Pressable>
      {!mine && <ReportSheet target={{ kind: "comment", id: comment.id }} person={person} open={reporting}
        onClose={() => setReporting(false)} onReported={() => forget(comment)} />}
    </View>
  );
}

function Tool({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 7, right: 7 }} onPress={onPress}>
      <Txt size="tiny" weight="semibold" color="gray500">{label}</Txt>
    </Pressable>
  );
}

function More({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={styles.more}>
      <Txt size="small" weight="medium" color="gray500">{label}</Txt>
      {busy && <ActivityIndicator size="small" color={colors.gray500} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  body: { fontSize: 15, lineHeight: 20 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 14, paddingVertical: 4 },
  like: { flexDirection: "row", alignItems: "center", gap: 4, height: 30, minWidth: 30, justifyContent: "flex-end" },
  replies: { marginLeft: 40, gap: 6 },
  more: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, alignSelf: "flex-start" },
});
