"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import type { CommentFocus } from "./pages";
import { timeAgo } from "@/features/auth-social/activity/shared";
import { shownName } from "@/features/auth-social/profile/shared";
import { addComment, deleteComment, setCommentLiked } from "./actions";
import { MentionInput } from "./mention-input";
import { useConfirmed } from "./use-confirmed";
import { ActionSlot } from "./action-count";
import type { FeedComment } from "./queries";

const SHOWN = 2;
const MAX_COMMENT = 500;

type Viewer = FeedComment["person"];
type Shown = FeedComment & { pending?: boolean };
const commentKey = (comment: FeedComment) => comment.id;
/** Who you're replying to: the thread's top comment id, and the person. */
type ReplyTo = { threadId: number; person: Viewer };

// The action row under a feed post (like, comment, save) and its comments:
// the latest two threads and "View all". Like Instagram, replies stay folded
// under their comment behind "—— View N replies" (then "Hide replies"),
// except the thread a notification sent you to, which opens on that comment. The comment box stays hidden until you tap the
// comment icon or Reply. A new comment shows right away; the server catches up.
export function PostComments({
  mealId,
  comments,
  viewer,
  postOwnerId,
  now,
  showAll = false,
  focus = null,
  total,
  older,
  like,
  menu,
  save,
}: {
  mealId: number;
  comments: FeedComment[];
  viewer: Viewer;
  postOwnerId: string;
  now: number;
  /** Open the comment traversal on the post detail page. */
  showAll?: boolean;
  /** A comment to open, scroll to and highlight (from a notification). */
  focus?: CommentFocus | null;
  total: number;
  older: string | null;
  /** The like button, shown first in the row. */
  like: React.ReactNode;
  /** The right end of the row: the bookmark and its count. */
  save?: React.ReactNode;
  /** Your own post's ⋯ menu, right after the comment icon. */
  menu?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(showAll);
  const [confirmed, setConfirmed] = useState<FeedComment[]>([]);
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const page = usePagedList({
    initial: { items: comments, nextCursor: older },
    url: `/post/${mealId}/comments`, itemKey: commentKey, prepend: true,
  });
  const recent = new Map(comments.map((comment) => [comment.id, comment]));
  const base = expanded ? page.items.map((comment) => recent.get(comment.id) ?? comment) : comments;
  const known = new Set(base.map(commentKey));
  const hasNew = expanded && comments.some((comment) => !known.has(comment.id));
  const extra = focus ? [focus.root, ...(focus.reply ? [focus.reply] : [])] : [];
  const byId = new Map([...extra, ...confirmed, ...base].filter((comment) => !deleted.has(comment.id))
    .map((comment) => [comment.id, comment]));
  const [list, addPending] = useOptimistic<Shown[], Shown>([...byId.values()], (current, added) => [...current, added]);
  const [openThreads, setOpenThreads] = useState(() => new Map(focus ? [[focus.root.id, true]] : []));
  const focusCommentId = focus?.reply?.id ?? focus?.root.id ?? null;
  const [flashId, setFlashId] = useState(focusCommentId);
  const commentsRef = useRef<HTMLUListElement>(null);
  const scrollAnchor = useRef<{ element: Element; top: number }>(null);
  useLayoutEffect(() => {
    const anchor = scrollAnchor.current;
    if (!anchor || page.pending) return;
    scrollAnchor.current = null;
    if (anchor.element.isConnected) window.scrollBy(0, anchor.element.getBoundingClientRect().top - anchor.top);
  }, [page.pending, page.items]);

  async function loadOlder() {
    if (page.pending) return;
    const anchor = commentsRef.current?.firstElementChild;
    if (anchor) scrollAnchor.current = { element: anchor, top: anchor.getBoundingClientRect().top };
    await page.load();
  }

  function resetThread() {
    page.reset({ items: comments, nextCursor: older });
  }

  function forget(id: number) {
    setDeleted((current) => new Set(current).add(id));
  }

  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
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

  const roots = list.filter((item) => item.parentId === null).sort(compareComments);
  const visible = expanded ? roots : roots.slice(-SHOWN);
  const count = Math.max(total, list.length);
  const setThreadOpen = (threadId: number, value: boolean) =>
    setOpenThreads((was) => new Map(was).set(threadId, value));
  const openThread = (threadId: number) => setThreadOpen(threadId, true);
  const rowId = (commentId: number) => `comment-${mealId}-${commentId}`;

  // Bring the notified-about comment into view once, then let the highlight fade.
  useEffect(() => {
    if (focusCommentId == null) return;
    document.getElementById(`comment-${mealId}-${focusCommentId}`)?.scrollIntoView({ block: "center" });
    const timer = setTimeout(() => setFlashId(null), 2500);
    return () => clearTimeout(timer);
  }, [focusCommentId, mealId]);

  const formId = `comment-form-${mealId}`;
  const inputId = `comment-${mealId}`;

  // Reply opens the box with "@name " filled in (not for your own comment),
  // and puts the caret after it.
  function startReply(comment: Shown) {
    const threadId = comment.parentId ?? comment.id;
    const mention = comment.person.id === viewer.id ? "" : `@${comment.person.username} `;
    setReplyTo({ threadId, person: comment.person });
    // Keep what you'd typed, unless it's only the last Reply's "@name".
    setText((was) => (!was.trim() || /^@[A-Za-z0-9_]+\s*$/.test(was) ? mention : was));
    setOpen(true);
    setError(null);
    requestAnimationFrame(() => {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    });
  }

  function closeBox() {
    setOpen(false);
    setReplyTo(null);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    const parentId = replyTo?.threadId ?? null;
    setError(null);
    setText("");
    closeBox();
    // Show your reply where it lands.
    if (parentId !== null) openThread(parentId);
    startSending(async () => {
      addPending({
        id: -Date.now(),
        at: new Date().toISOString(),
        body,
        parentId,
        mentions: [],
        person: viewer,
        likes: 0,
        likedByMe: false,
        pending: true,
      });
      const result = await addComment(mealId, body, parentId);
      if (result.comment) setConfirmed((current) => [...current, result.comment!]);
      if (result.error) {
        setError(result.error);
        setText(body); // give it back so nothing is lost
        // Still a reply, unless the comment you replied to is gone (then
        // sending again posts it as a plain comment).
        if (result.error !== "That comment was deleted.") setReplyTo(replyTo);
        setOpen(true);
      }
    });
  }

  const canDelete = (comment: Shown) =>
    !comment.pending && (comment.person.id === viewer.id || postOwnerId === viewer.id);

  return (
    <div className="mt-2">
      <div className="flex items-center gap-6">
        {like}
        <ActionSlot count={count}>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => (open ? closeBox() : setOpen(true))}
            aria-expanded={open}
            aria-controls={formId}
            aria-label={(open ? "Close comment box" : "Add a comment") + commentCount(count)}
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
      {(older !== null || roots.length > SHOWN || expanded && !showAll) && (
        <button
          type="button"
          onClick={() => {
            if (!expanded && page.items.length <= SHOWN && page.nextCursor) void page.load();
            setExpanded(!expanded);
          }}
          aria-expanded={expanded}
          className="py-1 text-sm font-medium text-slopkins-blue hover:underline"
        >
          {expanded ? "Hide comments" : `View all ${count} comments`}
        </button>
      )}

      {expanded && hasNew && (
        <button type="button" onClick={resetThread} className="block py-1 text-sm font-medium text-slopkins-blue hover:underline">
          Show new comments
        </button>
      )}
      {visible.length > 0 && (
        <ul ref={commentsRef} className="mt-1 space-y-3">
          {visible.map((top) => {
            const extras = list.filter((reply) => reply.parentId === top.id);
            const replyCount = Math.max(top.replyCount ?? 0, extras.length);
            const repliesOpen = openThreads.get(top.id) === true;
            return (
              <li key={top.id}>
                <CommentRow
                  id={rowId(top.id)}
                  comment={top}
                  now={now}
                  canDelete={canDelete(top)}
                  onReply={startReply}
                  onDeleted={forget}
                  highlighted={flashId === top.id}
                />
                {replyCount > 0 && (
                  <div className="ml-5">
                    {openThreads.has(top.id) && (
                      <div hidden={!repliesOpen}>
                        <PagedReplies
                          mealId={mealId}
                          parentId={top.id}
                          extras={extras}
                          deleted={deleted}
                          render={(reply) => (
                            <CommentRow id={rowId(reply.id)} comment={reply} now={now}
                              canDelete={canDelete(reply)} onReply={startReply} onDeleted={forget}
                              highlighted={flashId === reply.id} />
                          )}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setThreadOpen(top.id, !repliesOpen)}
                      aria-expanded={repliesOpen}
                      className="mt-1 flex items-center gap-2 py-0.5 text-xs font-semibold text-gray-400 hover:text-gray-600"
                    >
                      <span aria-hidden="true" className="h-px w-6 bg-gray-300 dark:bg-white/20" />
                      {repliesOpen ? "Hide replies" : `View ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {expanded && (page.nextCursor || page.error) && (
        <PageControls list={{ ...page, manual: !page.pending, load: loadOlder }} reload={resetThread} />
      )}

      {open && (
        <form ref={formRef} id={formId} onSubmit={submit} className="mt-2">
          {replyTo && (
            <p className="mb-1 flex items-center gap-1 px-1 text-xs text-gray-500">
              Replying to <span className="font-semibold">{shownName(replyTo.person)}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  // Drop the "@name " Reply filled in, if that's all there is.
                  setText((was) => (was.trim() === `@${replyTo.person.username}` ? "" : was));
                }}
                className="font-semibold hover:text-gray-700"
              >
                Cancel
              </button>
            </p>
          )}
          <div className="flex items-center gap-2">
            <label htmlFor={inputId} className="sr-only">
              {replyTo ? `Reply to ${shownName(replyTo.person)}` : "Add a comment"}
            </label>
            {/* text-base keeps iOS from zooming in when the box is tapped. */}
            <MentionInput
              id={inputId}
              value={text}
              onChange={setText}
              onEscape={closeBox}
              maxLength={MAX_COMMENT}
              placeholder={replyTo ? "Add a reply…" : "Add a comment…"}
              className="w-full rounded-full border border-gray-200 bg-gray-50 px-4 py-2 text-base text-gray-900 placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              className="shrink-0 rounded-full px-3 py-2 text-sm font-semibold text-slopkins-blue transition hover:bg-gray-100 disabled:opacity-40"
            >
              Post
            </button>
          </div>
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

function CommentRow({
  id,
  comment,
  now,
  canDelete,
  onReply,
  onDeleted,
  highlighted,
}: {
  id: string;
  comment: Shown;
  now: number;
  canDelete: boolean;
  onReply: (comment: Shown) => void;
  onDeleted: (id: number) => void;
  /** The comment a notification sent you to (fades after a moment). */
  highlighted: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();

  function remove() {
    setError(null);
    startDeleting(async () => {
      const result = await deleteComment(comment.id);
      if (result.error) setError(result.error);
      else onDeleted(comment.id);
    });
  }

  return (
    <div
      id={id}
      className={`-mx-2 flex scroll-mt-24 items-start gap-2 rounded-lg px-2 py-0.5 text-sm leading-snug transition-colors duration-1000 ${
        highlighted ? "bg-spirit-blue/15 dark:bg-spirit-blue/10" : ""
      } ${comment.pending || deleting ? "opacity-60" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <p>
          <Link href={`/u/${comment.person.username}`} className="font-semibold text-gray-900 hover:underline">
            {shownName(comment.person)}
          </Link>{" "}
          <span className="whitespace-pre-line break-words text-gray-700">
            <CommentText body={comment.body} mentions={comment.mentions ?? []} />
          </span>
        </p>
        {/* Time and actions on their own line, so Reply is always in the same spot. */}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-gray-400">
          {comment.pending ? <span>Posting…</span> : <time dateTime={comment.at}>{timeAgo(comment.at, now)}</time>}
          {!comment.pending && (
            <button type="button" onClick={() => onReply(comment)} className="font-semibold hover:text-gray-600">
              Reply
            </button>
          )}
          {canDelete &&
            (confirming ? (
              <>
                <button type="button" onClick={remove} disabled={deleting} className="font-semibold text-red-600">
                  Delete?
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="font-semibold hover:text-gray-600">
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="font-semibold hover:text-gray-600">
                Delete
              </button>
            ))}
          {error && (
            <span role="alert" className="text-red-600">
              {error}
            </span>
          )}
        </div>
      </div>
      {/* A new comment can't be liked until it's saved. */}
      {!comment.pending && <CommentLike commentId={comment.id} liked={comment.likedByMe} likes={comment.likes} />}
    </div>
  );
}

/** Same rule as add_comment: "@name" at the start or after a non-name character. */
const MENTION = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,20})(?![A-Za-z0-9_])/g;

// The comment's text, with each @mention of a real account linked to their profile.
function CommentText({ body, mentions }: { body: string; mentions: string[] }) {
  if (mentions.length === 0) return body;
  const known = new Set(mentions);
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const match of body.matchAll(MENTION)) {
    const username = match[2].toLowerCase();
    if (!known.has(username)) continue;
    const at = match.index + match[1].length;
    parts.push(body.slice(from, at));
    parts.push(
      <Link key={at} href={`/u/${username}`} className="font-semibold text-brand hover:underline">
        @{match[2]}
      </Link>,
    );
    from = at + 1 + match[2].length;
  }
  parts.push(body.slice(from));
  return parts;
}

function compareComments(a: FeedComment, b: FeedComment) {
  return a.at.localeCompare(b.at) || a.id - b.id;
}

function PagedReplies({ mealId, parentId, extras, deleted, render }: {
  mealId: number;
  parentId: number;
  extras: Shown[];
  deleted: Set<number>;
  render: (reply: Shown) => React.ReactNode;
}) {
  const initial = { items: [], nextCursor: "first" };
  const list = usePagedList<FeedComment>({
    initial,
    url: `/post/${mealId}/comments?parent=${parentId}`,
    itemKey: commentKey,
    prepend: true,
  });
  const { nextCursor, pending, error, load } = list;
  useEffect(() => {
    if (nextCursor === "first" && !pending && !error) void load();
  }, [nextCursor, pending, error, load]);
  const byId = new Map([...list.items, ...extras].filter((item) => !deleted.has(item.id))
    .map((item) => [item.id, item]));
  return (
    <>
      <ul className="mt-2 space-y-3">
        {[...byId.values()].sort(compareComments).map((item) => <li key={item.id}>{render(item)}</li>)}
      </ul>
      {(list.nextCursor || list.error) && (
        <PageControls list={{ ...list, manual: nextCursor !== "first" && !pending }} reload={() => list.reset(initial)} />
      )}
    </>
  );
}

// Small heart on the right of a comment, with its like count just left of it. Flips the
// moment you tap it, then the server catches up (same as LikeButton).
function CommentLike({ commentId, liked, likes }: { commentId: number; liked: boolean; likes: number }) {
  const [confirmed, setConfirmed] = useConfirmed({ liked, likes });
  const [shown, setShown] = useOptimistic(confirmed);
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");

  function toggle() {
    const next = !shown.liked;
    setError("");
    const after = { liked: next, likes: Math.max(0, shown.likes + (next ? 1 : -1)) };
    startTransition(async () => {
      setShown(after);
      const result = await setCommentLiked(commentId, next);
      startTransition(() => {
        if (result.error) setError(result.error);
        else setConfirmed(after);
      });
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
