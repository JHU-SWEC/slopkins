"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FeedPost } from "@slopkins/core/feed/queries";
import { MoreMenu } from "@/lib/more-menu";
import { deletePostAction } from "./actions";
import { EditPostDialog } from "./edit-post-dialog";
import { publishPostMutation } from "./post-mutation";

/** "⋯" on your own posts: Edit post (a popup for the notes, tags and photo), Re-rank and Delete post. */
export function PostMenu({ post, now }: { post: FeedPost; now: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);

  async function deletePost() {
    const result = await deletePostAction(post.id);
    publishPostMutation(post.id, result);
    return result;
  }

  return (
    <>
      <MoreMenu
        label="Post options"
        menuClassName="left-0 w-56"
        actions={[
          { label: "Edit post", onSelect: () => setEditing(true) },
          ...(post.ranking ? [{ label: "Re-rank", onSelect: () => router.push(`/rank?meal=${post.id}&change=1`) }] : []),
          {
            label: "Delete post",
            danger: true,
            confirm: { title: "Delete this post?", text: "It won't show on the feed anymore.", button: "Delete post" },
            run: deletePost,
            working: "Deleting…",
          },
        ]}
      />
      {editing && <EditPostDialog post={post} now={now} onClose={() => setEditing(false)} />}
    </>
  );
}
