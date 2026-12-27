import Link from "next/link";
import { listBox } from "@/features/ranking/components/styles";
import { Avatar } from "../profile/avatar";
import { avatarSrc } from "../profile/shared";
import { shownName } from "@slopkins/core/profile/shared";
import type { LeaderboardEntry } from "@slopkins/core/social/queries";

/**
 * The leaderboard as hairline-split rows, like Slop of the Week: place,
 * photo, name, and plates ranked on the right. Your own row says "You".
 */
export function LeaderboardList({ entries, viewerId }: { entries: LeaderboardEntry[]; viewerId: string | null }) {
  return (
    <ol className={`overflow-hidden ${listBox}`}>
      {entries.map((person, i) => {
        const name = shownName(person);
        return (
          <li key={person.id}>
            <Link href={`/u/${person.username}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-gray-50">
              <span className="w-6 shrink-0 text-center font-serif text-[1.06rem] text-gray-400 tabular-nums">{i + 1}</span>
              <span className="shrink-0">
                <Avatar src={avatarSrc(person.avatar_url)} name={name} size={36} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-semibold leading-snug">{name}</span>
                <span className="block text-[13px] leading-snug text-gray-500">
                  {person.id === viewerId ? "You" : `@${person.username}`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-serif text-[1.06rem] leading-none tabular-nums">{person.plates}</span>
                <span className="block text-[13px] text-gray-500">{person.plates === 1 ? "plate" : "plates"}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
