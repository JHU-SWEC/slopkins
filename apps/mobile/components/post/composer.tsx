import type { FeedComment } from "@slopkins/core/feed/queries";
import { typedMention } from "@slopkins/core/feed/text";
import { MAX_COMMENT } from "@slopkins/core/feed/writes";
import { shownName } from "@slopkins/core/profile/shared";
import { useState, type ComponentRef, type RefObject } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { FONTS, useColors } from "@/lib/theme";
import { usePeople } from "../tag-friends";
import { Avatar, Button, LinkText, Txt } from "../ui";

/** The comment box at the bottom of a post. Typing "@" suggests people to mention. */
export function Composer({ input, text, onChangeText, replyTo, onCancelReply, busy, error, onSend }: {
  input: RefObject<ComponentRef<typeof TextInput> | null>;
  text: string;
  onChangeText: (text: string) => void;
  replyTo: FeedComment["person"] | null;
  onCancelReply: () => void;
  busy: boolean;
  error: string | null;
  onSend: () => void;
}) {
  const colors = useColors();
  const [caret, setCaret] = useState(0);
  const before = text.slice(0, Math.min(caret, text.length));
  const typed = typedMention(before);
  const { data: people = [] } = usePeople(typed ?? "", typed !== null);

  function mention(username: string) {
    const start = before.replace(/@[A-Za-z0-9_]{0,20}$/, `@${username} `);
    onChangeText((start + text.slice(before.length)).slice(0, MAX_COMMENT));
    setCaret(start.length);
  }

  return (
    <View style={[styles.box, { borderColor: colors.gray200, backgroundColor: colors.background }]}>
      {typed !== null && people.length > 0 && (
        <ScrollView keyboardShouldPersistTaps="always" style={styles.people}>
          {people.slice(0, 6).map((person) => (
            <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={`Mention ${shownName(person)}`}
              onPress={() => mention(person.username)} style={styles.person}>
              <Avatar person={person} size={28} />
              <Txt size="small" weight="medium">{shownName(person)}</Txt>
              <Txt size="small" color="gray500">@{person.username}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {replyTo && (
        <Txt size="small" color="gray500">
          Replying to {shownName(replyTo)} · <LinkText size="small" color="gray600" onPress={onCancelReply}>Cancel</LinkText>
        </Txt>
      )}
      {error && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{error}</Txt>}
      <View style={styles.line}>
        <TextInput ref={input} value={text} onChangeText={onChangeText} maxLength={MAX_COMMENT} multiline
          onSelectionChange={({ nativeEvent }) => setCaret(nativeEvent.selection.end)}
          placeholder={replyTo ? "Add a reply…" : "Add a comment…"} placeholderTextColor={colors.gray500}
          accessibilityLabel={replyTo ? `Reply to ${shownName(replyTo)}` : "Add a comment"}
          style={[styles.input, { borderColor: colors.gray300, color: colors.foreground }]} />
        <Button label="Post" small busy={busy} disabled={!text.trim()} onPress={onSend} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  people: { maxHeight: 200 },
  person: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  line: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  input: {
    flex: 1, borderWidth: 1, borderRadius: 20, minHeight: 40, maxHeight: 120, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 9,
    fontFamily: FONTS.regular, fontSize: 16,
  },
});
