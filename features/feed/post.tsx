import Image from "next/image";
import { placeName } from "@/lib/halls";
import Link from "next/link";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { avatarSrc, shownName } from "@/features/auth-social/profile/shared";
import { timeAgo } from "@/features/auth-social/activity/shared";
import { addDays, formatDay, todayISO } from "@/lib/dates";
import { SerifScore } from "@/features/ranking/components/serif-score";
import { mealPhotoSrc } from "@/features/ranking/photo";
import { LikeButton } from "./like-button";
import type { CommentFocus } from "./pages";
import { PostComments } from "./post-comments";
import { plateTitle, titleNamesEvery } from "./plate-title";
import { PostMenu } from "./post-menu";
import { SafetyMenu } from "@/features/auth-social/safety/safety-menu";
import type { FeedComment, FeedPost, TaggedPerson } from "./queries";
import { SaveCount, SavePlateButton } from "./save-plate-button";

/**
 * One logged meal as a card: who, where, photo, dishes and the plate's score, then
 * likes, comments, and save. Used on the feed and on profiles. A text post
 * (kind "note") is just who, when, the text and photo, likes and comments.
 */
export function Post({
  post,
  now,
  mine,
  viewer,
  signedIn = true,
  showAllComments = false,
  focus = null,
}: {
  post: FeedPost;
  now: number;
  mine: boolean;
  /** Null only if your profile row couldn't be read; then there's no comment box. */
  viewer: FeedComment["person"] | null;
  /** Signed-out visitors (on a shared profile link) can't like, comment, or save. */
  signedIn?: boolean;
  /** The comment traversal opens on the post detail page. */
  showAllComments?: boolean;
  /** The comment and thread to show from a notification link. */
  focus?: CommentFocus | null;
}) {
  const name = shownName(post.person);
  const isNote = post.kind === "note";
  // Right end of the icon row: the bookmark, or on your own post how many saved
  // it. Text posts can't be saved.
  const rowEnd = isNote ? null : mine ? (
    <SaveCount saves={post.saves} />
  ) : (
    <SavePlateButton mealId={post.id} saved={post.savedByMe} saves={post.saves} />
  );
  // The ⋯ menu sits after the comment icon (kept out of the header so the
  // score sits in the same spot on every post): Edit and Delete on yours,
  // Report and Block on anyone else's.
  const menu = mine ? (
    <PostMenu post={post} now={now} />
  ) : signedIn ? (
    <SafetyMenu target={{ kind: "post", id: post.id }} person={{ id: post.person.id, username: post.person.username }} />
  ) : null;
  const profileHref = `/u/${post.person.username}`;
  const title = post.customTitle || plateTitle(post.dishes, post.meal);

  return (
    <li className="flex items-start gap-3 border-b border-gray-200 py-6 text-left first:pt-2">
      <Link href={profileHref} className="shrink-0">
        <Avatar src={avatarSrc(post.person.avatar_url)} name={name} size={40} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="break-words">
              <Link href={profileHref} className="font-medium hover:underline">
                {name}
              </Link>
              {post.tagged && post.tagged.length > 0 && <TaggedWith people={post.tagged} />}
            </p>
            <p className="text-sm text-gray-500">
              {isNote ? null : post.hall ? (
                <Link href={`/dining/${post.hall.slug}`} className="hover:underline">
                  {placeName(post.hall.slug, post.dishes.map((dish) => dish.source?.tab), post.hall.name)}
                </Link>
              ) : (
                "A dining hall"
              )}
              {!isNote && (
                <>
                  <MealWhen meal={post.meal} eatenOn={post.eatenOn} at={post.at} now={now} />
                  {" · "}
                </>
              )}
              <time dateTime={post.at}>{timeAgo(post.at, now)}</time>
            </p>
          </div>
          {/* The plate's score in its verdict color, in the same spot on every post.
              Your own unranked plate gets a nudge to rank it instead. */}
          {post.ranking ? (
            <SerifScore score={post.ranking.score} sentiment={post.ranking.sentiment} />
          ) : (
            mine && !isNote && (
              <Link
                href={`/rank?meal=${post.id}`}
                className="shrink-0 text-sm text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
              >
                Rank it
              </Link>
            )
          )}
        </div>

        {/* A text post leads with its text, like a tweet. */}
        {isNote && post.caption && (
          <p className="mt-1 break-words whitespace-pre-line text-[16px] leading-relaxed">{post.caption}</p>
        )}

        {post.photoPath && (
          // Every photo shows in the same square frame, cropped to fit: upright
          // and sideways phone photos both keep the plate in the middle.
          <div className="relative mt-4 aspect-square w-full max-w-sm overflow-hidden rounded-[14px] bg-gray-100">
            <Image
              src={mealPhotoSrc(post.photoPath)}
              alt={isNote ? `${name}'s photo` : `${name}'s meal${post.hall ? ` at ${placeName(post.hall.slug, post.dishes.map((dish) => dish.source?.tab), post.hall.name)}` : ""}`}
              fill
              sizes="(max-width: 480px) calc(100vw - 84px), 384px"
              className="object-cover"
            />
          </div>
        )}

        {/* What was on the plate, as one line: a short generated title. */}
        {(post.customTitle || post.dishes.length > 0) && (
          <div className="mt-2">
            <p className="break-words font-serif text-[1.2rem] leading-[1.12] text-pretty">
              {title}
            </p>
            {/* The full list, only when the title leaves dishes out. */}
            {!titleNamesEvery(post.dishes, title) && (
              <details className="group mt-2 text-sm">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1 text-gray-500 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current [&::-webkit-details-marker]:hidden">
                  All Items
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    className="size-3.5 transition-transform group-open:rotate-180"
                  >
                    <path d="m3.5 6 4.5 4 4.5-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </summary>
                <ul className="mt-1 space-y-1 text-gray-600">
                  {post.dishes.map((dish) => (
                    <li key={dish.id}>{dish.name}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        {!isNote && post.caption && (
          <p className="mt-3 break-words whitespace-pre-line text-[15px] leading-relaxed text-gray-600">{post.caption}</p>
        )}

        {/* Like, comment (and your ⋯ menu) on the left; the bookmark on the right. */}
        {!signedIn ? null : viewer ? (
          <PostComments
            mealId={post.id}
            comments={post.comments}
            viewer={viewer}
            postOwnerId={post.person.id}
            now={now}
            showAll={showAllComments}
            focus={focus}
            total={post.commentCount ?? post.comments.length}
            older={post.olderComments ?? null}
            like={<LikeButton mealId={post.id} liked={post.likedByMe} likes={post.likes} />}
            menu={menu}
            save={rowEnd}
          />
        ) : (
          <div className="mt-2 flex items-center gap-6">
            <LikeButton mealId={post.id} liked={post.likedByMe} likes={post.likes} />
            {menu && <div className="-mx-3">{menu}</div>}
            {rowEnd}
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * " with Sam and Alex" after the poster's name. Past three names, the rest
 * fold into "and 2 others" (hover for who).
 */
function TaggedWith({ people }: { people: TaggedPerson[] }) {
  const shown = people.length > 3 ? people.slice(0, 2) : people;
  const rest = people.slice(shown.length);
  const names = shown.map((person) => (
    <Link key={person.id} href={`/u/${person.username}`} className="font-medium text-foreground hover:underline">
      {shownName(person)}
    </Link>
  ));
  const last = rest.length ? (
    <span key="rest" title={rest.map(shownName).join(", ")}>
      {rest.length} others
    </span>
  ) : names.pop();
  return (
    <span className="text-gray-500">
      {" with "}
      {names.map((link, index) => (
        <span key={index}>
          {index > 0 && ", "}
          {link}
        </span>
      ))}
      {names.length > 0 && " and "}
      {last}
    </span>
  );
}

/**
 * " · Dinner" after the hall. A meal logged on a later day than it was eaten
 * also says when: " · Dinner yesterday", " · Dinner on Tuesday", " · Lunch on Nov 22".
 */
function MealWhen({ meal, eatenOn, at, now }: { meal: string | null; eatenOn?: string; at: string; now: number }) {
  const late = eatenOn && eatenOn < todayISO(new Date(at)) ? eatenOn : null;
  const today = todayISO(new Date(now));
  const day = !late
    ? null
    : late === addDays(today, -1)
      ? "yesterday"
      : `on ${formatDay(late, late >= addDays(today, -6) ? { weekday: "long", month: undefined, day: undefined } : { weekday: undefined })}`;
  if (!meal && !day) return null;
  return (
    <>
      {" · "}
      {meal ? <span className="capitalize">{meal}</span> : null}
      {day && (meal ? ` ${day}` : day.replace(/^on /, "").replace(/^./, (c) => c.toUpperCase()))}
    </>
  );
}
