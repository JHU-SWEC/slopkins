import { friendsLine } from "@slopkins/core/dining/friends";
import Link from "next/link";
import { Avatar } from "@/features/auth-social/profile/avatar";
import type { Friend } from "@/features/dining/hall-summaries";
import { HallTabs } from "./hall-tabs";

/**
 * The top of a hall's page: the way back to every hall (the map), then the
 * halls as the page's title. Whether it's serving is in the menu's status row
 * just below ("Serving now"), so it isn't repeated here. date: the day being
 * shown, when it isn't today, so switching halls keeps it.
 */
export function HallHeading({ date }: { date: string | null }) {
  return (
    // #menu-top: where "Top of menu" (BackToMenuTop) scrolls to. On phones it
    // starts below the floating bell/menu row.
    <div id="menu-top" className="winter-flush mt-5 scroll-mt-4 md:mt-0">
      <Link href="/dining" className="-ml-1 inline-flex items-center gap-0.5 py-1 text-sm text-gray-500 transition hover:text-foreground">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
          <path d="M15 5l-7 7 7 7" />
        </svg>
        All halls
      </Link>
      <HallTabs date={date} />
    </div>
  );
}

/** Under the hall's name: the people you follow who ate here today. */
export function HallFriends({ friends }: { friends: Friend[] }) {
  if (friends.length === 0) return null;
  return (
    <div className="mt-2.5 flex items-center gap-2 text-[13px] text-gray-500">
      <span className="flex">
        {friends.slice(0, 3).map((friend, i) => (
          <span key={friend.id} className={`rounded-full ring-2 ring-background ${i ? "-ml-1.5" : ""}`}>
            <Avatar src={friend.avatar} name={friend.name} size={22} />
          </span>
        ))}
      </span>
      <span>{friendsLine(friends.map((friend) => friend.name))}</span>
    </div>
  );
}
