import type { FeedPost } from "@slopkins/core/feed/queries";
import { MAX_NOTES } from "@slopkins/core/feed/writes";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { messageOf } from "@/lib/api";
import { photoUrl } from "@/lib/photo";
import { useEditPost } from "@/lib/posts";
import { FONTS, useColors } from "@/lib/theme";
import { Sheet } from "../sheet";
import { TagFriends } from "../tag-friends";
import { Button, LinkText, Txt } from "../ui";

/** Change your post's caption and tags, or take its photo off. Nothing is saved until Save. */
export function EditPost({ post, open, onClose }: { post: FeedPost; open: boolean; onClose: () => void }) {
  return (
    <Sheet title="Edit post" open={open} onClose={onClose}>
      {/* Starts from what's saved each time it opens. */}
      {open && <Form post={post} onDone={onClose} />}
    </Sheet>
  );
}

const ids = (people: { id: string }[]) => people.map((person) => person.id);

function Form({ post, onDone }: { post: FeedPost; onDone: () => void }) {
  const colors = useColors();
  const [notes, setNotes] = useState(post.caption ?? "");
  const [removePhoto, setRemovePhoto] = useState(false);
  const [tagged, setTagged] = useState(post.tagged ?? []);
  const edit = useEditPost(post.id);
  const changes = {
    ...(notes.trim() !== (post.caption ?? "") && { notes: notes.trim() }),
    ...(ids(tagged).join() !== ids(post.tagged ?? []).join() && { tagged: ids(tagged) }),
    ...(removePhoto && { removePhoto }),
  };
  const isNote = post.kind === "note";
  // A text post needs some text or a photo left.
  const empty = isNote && !notes.trim() && (!post.photoPath || removePhoto);

  return (
    <>
      {post.photoPath && (
        <View style={{ gap: 10, alignItems: "flex-start" }}>
          <Image source={photoUrl(post.photoPath)} accessibilityLabel="Your photo" contentFit="cover"
            style={[styles.photo, { backgroundColor: colors.gray100 }, removePhoto && { opacity: 0.3 }]} />
          {removePhoto && <Txt size="small" color="gray500">The photo will be removed when you save.</Txt>}
          <LinkText size="small" color={removePhoto ? "foreground" : "danger"} onPress={() => setRemovePhoto(!removePhoto)}>
            {removePhoto ? "Keep photo" : "Remove photo"}
          </LinkText>
        </View>
      )}
      <View>
        <TextInput value={notes} onChangeText={setNotes} maxLength={MAX_NOTES} multiline scrollEnabled={false}
          placeholder={isNote ? "What's on your mind?" : "Add a caption…"} placeholderTextColor={colors.gray500}
          accessibilityLabel={isNote ? "Post" : "Caption"}
          style={[styles.field, { borderColor: colors.gray200, color: colors.foreground }]} />
        {/* Only near the limit; the box itself stops there. */}
        {notes.length >= MAX_NOTES - 50 && <Txt size="tiny" color="gray500">{MAX_NOTES - notes.length} left</Txt>}
        {!isNote && <TagFriends tagged={tagged} onChange={setTagged} />}
      </View>
      {edit.error && <Txt size="small" color="danger" accessibilityLiveRegion="polite">{messageOf(edit.error)}</Txt>}
      <Button label="Save" busy={edit.isPending} disabled={empty || Object.keys(changes).length === 0}
        onPress={() => edit.mutate(changes, { onSuccess: onDone })} />
    </>
  );
}

const styles = StyleSheet.create({
  photo: { width: 200, height: 200, borderRadius: 12 },
  field: { borderBottomWidth: 1, minHeight: 48, paddingVertical: 12, fontFamily: FONTS.regular, fontSize: 16 },
});
