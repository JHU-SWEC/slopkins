"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { timeAgo } from "@/features/auth-social/activity/shared";
import { shownName } from "@/features/auth-social/profile/shared";
import { addComment, deleteComment, setCommentLiked } from "./actions";
import { ActionSlot } from "./action-count";
import type { FeedComment } from "./queries";

const SHOWN = 2;
const MAX_COMMENT = 500;

type Viewer = FeedComment["person"];
type Shown = FeedComment & { pending?: boolean };

// The action row under a feed post (like, comment, save) and its comments:
// the latest two and "View all". The comment box stays hidden until you tap
// the comment icon. A new comment shows right away; the server catches up.
export function PostComments({
  mealId,
  comments,
  viewer,
  postOwnerId,
  now,
  like,
  menu,
  save,
}: {
  mealId: number;
  comments: FeedComment[];
  viewer: Viewer;
  postOwnerId: string;
  now: number;
  /** The like button, shown first in the row. */
  like: React.ReactNode;
  /** The right end of the row: the bookmark and its count. */
  save?: React.ReactNode;
  /** Your own post's ⋯ menu, right after the comment icon. */
  menu?: React.ReactNode;
}) {
  const [list, addPending] = useOptimistic<Shown[], Shown>(comments, (current, added) => [...current, added]);
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // A tap anywhere outside the box closes it. Typed text is kept for next time.
  // The comment icon is left out so its own toggle still works.
  // Only a real tap counts, not a scroll: on touch, the browser cancels the
  // pointer once a scroll starts (pointercancel, no pointerup), and a drag that
  // moves more than a few px is ignored too. We don't listen for `click` on
  // document because iOS Safari doesn't send it for taps on plain elements.
  useEffect(() => {
    if (!open) return;
    let start: { x: number; y: number; id: number } | null = null;
    const outside = (target: EventTarget | null) =>
      !(formRef.current?.contains(target as Node) || toggleRef.current?.contains(target as Node));

    function onDown(event: PointerEvent) {
      start = outside(event.target) ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
    }
    function onUp(event: PointerEvent) {
      if (!start || event.pointerId !== start.id) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      start = null;
      if (moved < 10) setOpen(false);
    }
    function onCancel() {
      start = null;
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
    };
  }, [open]);

  const visible = expanded ? list : list.slice(-SHOWN);
  const hidden = list.length - visible.length;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setError(null);
    setText("");
    setOpen(false);
    startSending(async () => {
      addPending({
        id: -Date.now(),
        at: new Date().toISOString(),
        body,
        person: viewer,
        likes: 0,
        likedByMe: false,
        pending: true,
      });
      const result = await addComment(mealId, body);
      if (result.error) {
        setError(result.error);
        setText(body); // give it back so nothing is lost
        setOpen(true);
      }
    });
  }

  const formId = `comment-form-${mealId}`;

  return (
    <div className="mt-2">
      <div className="flex items-center gap-6">
        {like}
        <ActionSlot count={list.length}>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen((was) => !was)}
            aria-expanded={open}
            aria-controls={formId}
            aria-label={(open ? "Close comment box" : "Add a comment") + commentCount(list.length)}
            className={`grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-gray-100 ${
              open ? "text-brand" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {/* Rounded speech bubble, tail at the bottom left (Substack style). */}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-6"
            >
              <path d="M8 4h8a5 5 0 0 1 5 5v3a5 5 0 0 1-5 5h-5.5L6 20.5V17a5 5 0 0 1-3-4.6V9a5 5 0 0 1 5-5Z" />
            </svg>
          </button>
        </ActionSlot>
        {menu && <div className="-mx-3">{menu}</div>}
        {save}
      </div>

      {/* "View all" opens the rest; then the same spot offers to hide them again. */}
      {(hidden > 0 || (expanded && list.length > SHOWN)) && (
        <button
          type="button"
          onClick={() => setExpanded((was) => !was)}
          aria-expanded={expanded}
          className="py-1 text-sm font-medium text-slopkins-blue hover:underline"
        >
          {expanded ? "Hide comments" : `View all ${list.length} comments`}
        </button>
      )}

      {visible.length > 0 && (
        <ul className="space-y-1.5">
          {visible.map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              now={now}
              canDelete={!comment.pending && (comment.person.id === viewer.id || postOwnerId === viewer.id)}
            />
          ))}
        </ul>
      )}

      {open && (
        <form ref={formRef} id={formId} onSubmit={submit} className="mt-2 flex items-center gap-2">
          <label htmlFor={`comment-${mealId}`} className="sr-only">
            Add a comment
          </label>
          {/* text-base keeps iOS from zooming in when the box is tapped. */}
          <input
            id={`comment-${mealId}`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={MAX_COMMENT}
            enterKeyHint="send"
            autoComplete="off"
            // Opened on purpose by tapping the icon, so go straight to typing.
            autoFocus
            onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
            placeholder="Add a comment…"
            className="min-w-0 flex-1 rounded-full border border-gray-200 bg-gray-50 px-4 py-2 text-base text-gray-900 placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className="shrink-0 rounded-full px-3 py-2 text-sm font-semibold text-slopkins-blue transition hover:bg-gray-100 disabled:opacity-40"
          >
            Post
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function CommentRow({ comment, now, canDelete }: { comment: Shown; now: number; canDelete: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();

  function remove() {
    setError(null);
    startDeleting(async () => {
      const result = await deleteComment(comment.id);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li className={`flex items-start gap-2 text-sm leading-snug ${comment.pending || deleting ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
      <Link href={`/u/${comment.person.username}`} className="font-semibold text-gray-900 hover:underline">
        {shownName(comment.person)}
      </Link>{" "}
      <span className="whitespace-pre-line break-words text-gray-700">{comment.body}</span>{" "}
      <span className="whitespace-nowrap text-xs text-gray-400">
        {comment.pending ? "Posting…" : <time dateTime={comment.at}>{timeAgo(comment.at, now)}</time>}
        {canDelete &&
          (confirming ? (
            <>
              {" · "}
              <button type="button" onClick={remove} disabled={deleting} className="font-semibold text-red-600">
                Delete?
              </button>
              {" · "}
              <button type="button" onClick={() => setConfirming(false)} className="font-semibold">
                Cancel
              </button>
            </>
          ) : (
            <>
              {" · "}
              <button type="button" onClick={() => setConfirming(true)} className="font-semibold hover:text-gray-600">
                Delete
              </button>
            </>
          ))}
      </span>
      {error && (
        <span role="alert" className="ml-2 text-xs text-red-600">
          {error}
        </span>
      )}
      </div>
      {/* A new comment can't be liked until it's saved. */}
      {!comment.pending && <CommentLike commentId={comment.id} liked={comment.likedByMe} likes={comment.likes} />}
    </li>
  );
}

// Small heart on the right of a comment, with its like count just left of it. Flips the
// moment you tap it, then the server catches up (same as LikeButton).
function CommentLike({ commentId, liked, likes }: { commentId: number; liked: boolean; likes: number }) {
  const [shown, setShown] = useOptimistic({ liked, likes });
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");

  function toggle() {
    const next = !shown.liked;
    setError("");
    startTransition(async () => {
      setShown({ liked: next, likes: Math.max(0, shown.likes + (next ? 1 : -1)) });
      const result = await setCommentLiked(commentId, next);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex shrink-0 items-center">
      {/* Count on the left, so the heart stays put at the right edge. */}
      {shown.likes > 0 && <span className="text-xs text-gray-400 tabular-nums">{shown.likes}</span>}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={shown.liked}
        aria-label={shown.liked ? "Unlike comment" : "Like comment"}
        title={error || undefined}
        className={`grid size-6 place-items-center rounded-full transition ${
          shown.liked ? "text-rose-500" : "text-gray-300 hover:text-gray-500"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill={shown.liked ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="size-3.5"
        >
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      </button>
      {error && (
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
    </div>
  );
}

// " (3 comments)", for screen readers: the number beside the icon is hidden from them.
function commentCount(count: number) {
  return count > 0 ? ` (${count} ${count === 1 ? "comment" : "comments"})` : "";
}
