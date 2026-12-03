import Link from "next/link";
import { Avatar } from "../profile/avatar";
import { avatarSrc, shownName } from "../profile/shared";
import { FollowButton } from "../social/follow-button";
import type { ActivityItem, FavoriteOnMenuItem } from "./queries";
import { timeAgo } from "./shared";

// Two groups: New (since your last visit) and Earlier (everything else).
export function ActivityList({
  items,
  lastSeen,
  now,
}: {
  items: ActivityItem[];
  /** When you last opened Activity (ISO), or null on your first visit (all new). */
  lastSeen: string | null;
  now: number;
}) {
  // Matches the bell's badge, which counts everything on a first visit.
  const isNew = (item: ActivityItem) => lastSeen === null || item.at > lastSeen;

  const groups = [
    { title: "New", items: items.filter(isNew) },
    { title: "Earlier", items: items.filter((i) => !isNew(i)) },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400">{group.title}</h2>
          <ul className="mt-1 divide-y divide-gray-100 dark:divide-white/10">
            {group.items.map((item) => (
              <Row key={item.key} item={item} highlighted={group.title === "New"} now={now} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const ROW = "-mx-3 flex items-start gap-3 rounded-2xl px-3 py-3";
const HIGHLIGHT = "bg-spirit-blue/15 dark:bg-spirit-blue/10";

function Row({ item, highlighted, now }: { item: ActivityItem; highlighted: boolean; now: number }) {
  if (item.kind === "favorite") return <FavoriteRow item={item} highlighted={highlighted} now={now} />;
  const name = shownName(item.person);
  const profileHref = `/u/${item.person.username}`;

  return (
    <li className={`${ROW} ${highlighted ? HIGHLIGHT : ""}`}>
      <Link href={profileHref} className="shrink-0">
        <Avatar src={avatarSrc(item.person.avatar_url)} name={name} size={44} />
      </Link>

      <div className="min-w-0 flex-1 text-sm leading-snug">
        <p>
          <Link href={profileHref} className="font-semibold hover:underline">
            {name}
          </Link>{" "}
          <Sentence item={item} />{" "}
          <time dateTime={item.at} className="whitespace-nowrap text-gray-400">
            {timeAgo(item.at, now)}
          </time>
        </p>
      </div>

      {item.kind === "follow" && (
        <FollowButton
          targetId={item.person.id}
          username={item.person.username}
          following={item.iFollow}
          followsMe
          signedIn
          className="shrink-0"
        />
      )}
    </li>
  );
}

/** "Chicken Tenders, one of your favorites, is on today's menu at FFC (Lunch, Dinner)." */
function FavoriteRow({ item, highlighted, now }: { item: FavoriteOnMenuItem; highlighted: boolean; now: number }) {
  return (
    <li className={`${ROW} ${highlighted ? HIGHLIGHT : ""}`}>
      {/* A heart where the avatar would be: this one isn't from a person. */}
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-500 dark:bg-rose-500/15">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="currentColor">
          <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z" />
        </svg>
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <p>
          <span className="font-semibold">{item.dishName}</span>, one of your favorites, is on today&apos;s menu at{" "}
          {item.places.map((place, i) => (
            <span key={place.hall.slug}>
              {i > 0 && (i === item.places.length - 1 ? " and " : ", ")}
              <Link href={`/dining/${place.hall.slug}`} className="font-semibold hover:underline">
                {place.hall.name}
              </Link>{" "}
              ({place.labels.join(", ")})
            </span>
          ))}
          .{" "}
          <time dateTime={item.at} className="whitespace-nowrap text-gray-400">
            {timeAgo(item.at, now)}
          </time>
        </p>
      </div>
    </li>
  );
}

function Sentence({ item }: { item: Exclude<ActivityItem, FavoriteOnMenuItem> }) {
  switch (item.kind) {
    case "follow":
      return <>started following you.</>;
    case "comment":
      return (
        <>
          commented: <span className="italic text-gray-500 dark:text-white/60">{item.body}</span> on your{" "}
          {item.meal ?? "meal"}
          {item.hall && (
            <>
              {" "}
              at{" "}
              <Link href={`/dining/${item.hall.slug}`} className="font-semibold hover:underline">
                {item.hall.name}
              </Link>
            </>
          )}
          .
        </>
      );
    case "like":
      return (
        <>
          liked your {item.meal ?? "meal"}
          {item.hall && (
            <>
              {" "}
              at{" "}
              <Link href={`/dining/${item.hall.slug}`} className="font-semibold hover:underline">
                {item.hall.name}
              </Link>
            </>
          )}
          .
        </>
      );
    case "save":
      return (
        <>
          bookmarked your {item.meal ?? "meal"}
          {item.hall && (
            <>
              {" "}
              at{" "}
              <Link href={`/dining/${item.hall.slug}`} className="font-semibold hover:underline">
                {item.hall.name}
              </Link>
            </>
          )}
          .
        </>
      );
  }
}
