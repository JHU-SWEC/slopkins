import Link from "next/link";
import { EmptyState, type EmptyAction } from "@/lib/ui";
import { DeveloperBadge } from "../profile/developer-badge";
import { Avatar } from "../profile/avatar";
import { avatarSrc } from "../profile/shared";
import { shownName } from "@slopkins/core/profile/shared";
import { FollowButton } from "./follow-button";
import type { Person } from "@slopkins/core/social/queries";

// A list of people: photo, name, @username, and a Follow button.
// Used for followers, following, and search results.
export function PeopleList({
  people,
  viewerId,
  empty,
  emptyAction,
}: {
  people: Person[];
  /** The signed-in user's id, or null if signed out. */
  viewerId: string | null;
  /** What to say when the list is empty, and optionally one next step. */
  empty: string;
  emptyAction?: EmptyAction;
}) {
  if (people.length === 0) {
    return <EmptyState action={emptyAction}>{empty}</EmptyState>;
  }

  return (
    <ul className="divide-y divide-gray-100 dark:divide-white/10">
      {people.map((person) => {
        const name = shownName(person);
        const sub = person.detail ?? (person.display_name ? `@${person.username}` : null);
        // When they follow you and you don't follow back, the button already
        // says "Follow back", so the tag would only repeat it (and squeeze the line).
        const showFollowsYou = person.followsMe && person.iFollow;
        return (
          <li key={person.id} className="flex items-center gap-3 py-3">
            <Link href={`/u/${person.username}`} className="group/person flex min-w-0 flex-1 items-center gap-3">
              {/* shrink-0: otherwise a long name squeezes the photo on phones */}
              <span className="shrink-0">
                <Avatar src={avatarSrc(person.avatar_url)} name={name} size={44} />
              </span>
              {/* Name on top; one quiet line under it: the detail ("2 plates this
                  week") when there is one, else @username. */}
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="min-w-0 break-words font-semibold leading-snug">{name}</span>
                  {person.is_developer && <DeveloperBadge insideLink />}
                </span>
                {(sub || showFollowsYou) && (
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm leading-snug text-gray-500 dark:text-white/60">
                    {sub && <span className="min-w-0 break-words">{sub}</span>}
                    {showFollowsYou && (
                      <span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium dark:bg-white/10">
                        Follows you
                      </span>
                    )}
                  </span>
                )}
              </span>
            </Link>
            {person.id === viewerId ? (
              <span className="text-sm text-gray-400 dark:text-white/50">You</span>
            ) : (
              <FollowButton
                targetId={person.id}
                username={person.username}
                following={person.iFollow}
                followsMe={person.followsMe}
                signedIn={viewerId !== null}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
