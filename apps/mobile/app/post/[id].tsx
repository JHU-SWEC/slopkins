import type { FeedComment } from "@slopkins/core/feed/queries";
import { isBigintId } from "@slopkins/core/page-cursor";
import { useQueryClient } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View, type TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Comments } from "@/components/post/comments";
import { Composer } from "@/components/post/composer";
import { Post } from "@/components/post/post";
import { Empty, Loading, LoadError } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useAddComment, usePost } from "@/lib/posts";
import { useViewerId } from "@/lib/session";
import { useRefresh } from "@/lib/use-refresh";

type Detail = NonNullable<ReturnType<typeof usePost>["data"]>;

// One post with all its comments. ?comment=<id>, from a notification, opens at
// that comment; ?write=1 opens the keyboard.
export default function PostScreen() {
  const { id, comment, write } = useLocalSearchParams<{ id: string; comment?: string; write?: string }>();
  const valid = isBigintId(id);
  return (
    <>
      <Stack.Screen options={{ title: "Post" }} />
      {valid ? <LoadPost id={id} focus={comment && isBigintId(comment) ? comment : undefined} write={!!write} /> : <Gone />}
    </>
  );
}

const Gone = () => (
  <Empty action="Go to feed" onAction={() => router.dismissTo("/feed")}>This post isn&apos;t here anymore. It may have been deleted.</Empty>
);

function LoadPost({ id, focus, write }: { id: string; focus: string | undefined; write: boolean }) {
  const query = usePost(id, focus);
  const queries = useQueryClient();
  const { refreshing, refresh } = useRefresh(query, { refetch: () => queries.refetchQueries({ queryKey: ["comments"] }) });
  if (query.isPending) return <Loading />;
  if (!query.data) return <LoadError message={messageOf(query.error, "Couldn't load this post.")} onRetry={() => void query.refetch()} />;
  if (!query.data.post) return <Gone />;
  return (
    <Thread post={query.data.post} detail={query.data} loadedAt={query.dataUpdatedAt} write={write}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />} />
  );
}

function Thread({ post, detail, loadedAt, write, refreshControl }: {
  post: NonNullable<Detail["post"]>;
  detail: Detail;
  loadedAt: number;
  write: boolean;
  refreshControl: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
}) {
  const headerHeight = useHeaderHeight();
  const viewer = useViewerId();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<{ thread: number; person: FeedComment["person"] } | null>(null);
  const [openThread, setOpenThread] = useState<number | null>(null);
  const add = useAddComment(post.id);

  // The comment a notification was about: scroll to it, then let the highlight fade.
  const [flashId, setFlashId] = useState(detail.focus?.reply?.id ?? detail.focus?.root.id ?? null);
  const scrolled = useRef(false);
  const showRow = useCallback((row: ComponentRef<typeof View>) => {
    if (scrolled.current || !content.current) return;
    row.measureLayout(content.current, (_x, y) => {
      scrolled.current = true;
      scroll.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
    });
    setTimeout(() => setFlashId(null), 2500);
  }, []);

  useEffect(() => {
    if (!write) return;
    // Once the screen has slid in; iOS drops the keyboard if it opens sooner.
    const timer = setTimeout(() => input.current?.focus(), 450);
    return () => clearTimeout(timer);
  }, [write]);

  function reply(comment: FeedComment) {
    setReplyTo({ thread: comment.parentId ?? comment.id, person: comment.person });
    // Keep what was typed, unless it's only the last Reply's "@name".
    const mention = comment.person.id === viewer ? "" : `@${comment.person.username} `;
    setText((was) => (!was.trim() || /^@[A-Za-z0-9_]+\s*$/.test(was) ? mention : was));
    add.reset();
    input.current?.focus();
  }

  function cancelReply() {
    setText((was) => (was.trim() === `@${replyTo?.person.username}` ? "" : was));
    setReplyTo(null);
  }

  function send() {
    const parentId = replyTo?.thread ?? null;
    add.mutate({ body: text.trim(), parentId }, {
      onSuccess: () => {
        setText("");
        setReplyTo(null);
        input.current?.blur();
        if (parentId === null) requestAnimationFrame(() => scroll.current?.scrollToEnd());
        else setOpenThread(parentId);
      },
      // If the comment being answered is gone, sending again posts a plain one.
      onError: (error) => { if (messageOf(error) === "That comment was deleted.") setReplyTo(null); },
    });
  }

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={{ flex: 1 }}>
        <ScrollView ref={scroll} refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View ref={content} collapsable={false}>
            <Post post={post} now={loadedAt} onComment={() => input.current?.focus()} />
            {viewer && (
              <View style={styles.comments}>
                <Comments post={post} now={loadedAt} focus={detail.focus} openThread={openThread}
                  flashId={flashId} onFlashRow={showRow} onReply={reply} />
              </View>
            )}
          </View>
        </ScrollView>
        {viewer && (
          <Composer input={input} text={text} onChangeText={setText} replyTo={replyTo?.person ?? null} onCancelReply={cancelReply}
            busy={add.isPending} error={add.error ? messageOf(add.error) : null} onSend={send} />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ comments: { paddingHorizontal: 16, paddingBottom: 24 } });
