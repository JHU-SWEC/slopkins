import Link from "next/link";

export type FollowKind = "followers" | "following";

export function FollowTabs({ username, active, counts }: {
  username: string; active: FollowKind; counts: { followers: number; following: number };
}) {
  const tabs = [
    { id: "followers", label: `${counts.followers} ${counts.followers === 1 ? "Follower" : "Followers"}` },
    { id: "following", label: `${counts.following} Following` },
  ] as const;
  return (
    <nav aria-label="Followers and following" className="mt-5 flex border-b border-gray-200 text-sm font-semibold">
      {tabs.map(({ id, label }) => (
        <Link key={id} href={`/u/${encodeURIComponent(username)}/${id}`} scroll={false} prefetch={false}
          aria-current={id === active ? "page" : undefined}
          className={`-mb-px flex-1 whitespace-nowrap border-b-2 px-2 py-3 text-center transition ${
            id === active ? "border-gray-900 text-gray-900" : "border-transparent text-gray-400 hover:text-gray-600"
          }`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
