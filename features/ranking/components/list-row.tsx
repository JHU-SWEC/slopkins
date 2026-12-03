import Image from "next/image";
import Link from "next/link";
import { plateTitle } from "@/features/feed/plate-title";
import { mealPhotoSrc } from "../photo";

// Building blocks shared by the profile's list tabs (Rankings, Want to Try), so
// both look like the Activity tab and Notifications: rows on the page split by
// hairlines, the plate's name in the post's type, and a soft hover on rows
// that open something.

/** The list: hairlines between rows and one under the last, like the posts on Activity. */
export const LIST_BOX = "divide-y divide-gray-200 border-b border-gray-200";

/** The quiet count above a list, e.g. "12 plates". */
export function ListCount({ count, one, many }: { count: number; one: string; many: string }) {
  return <p className="text-sm text-gray-500">{count === 1 ? `1 ${one}` : `${count} ${many}`}</p>;
}

/** A plate's name as posts show it ("Southwest Chicken Sandwich & Baked Sweet Potato"). */
export function plateNameFrom(dishes: { id?: number; name: string }[], meal: string | null): string {
  return plateTitle(
    dishes.map((dish, i) => ({ id: dish.id ?? i, name: dish.name })),
    meal,
  );
}

const ROW = "flex min-w-0 flex-1 items-center gap-3 py-3.5";

/**
 * One row's content. With `href` the whole row opens it and gets the soft
 * hover Notifications rows have; the hover reaches a little past the
 * hairlines on the left (and the right, unless a button follows).
 */
export function ListRow({
  href,
  trailingButton = false,
  children,
}: {
  href?: string;
  trailingButton?: boolean;
  children: React.ReactNode;
}) {
  if (!href) return <div className={ROW}>{children}</div>;
  return (
    <Link
      href={href}
      className={`${ROW} -ml-3 rounded-xl pl-3 transition hover:bg-gray-50 dark:hover:bg-white/5 ${trailingButton ? "pr-2" : "-mr-3 pr-3"}`}
    >
      {children}
    </Link>
  );
}

/** A row's title (the plate or dish name) and one muted line under it. */
export function RowText({ title, detail }: { title: string; detail?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-serif text-[1.05rem] leading-[1.15] text-pretty">{title}</span>
      {detail && <span className="mt-1 block truncate text-[13px] text-gray-500">{detail}</span>}
    </span>
  );
}

/** A small square photo of a plate, or a fork and knife when there's none. */
export function PlateThumb({ photoPath }: { photoPath: string | null }) {
  return (
    <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-gray-100 text-gray-400">
      {photoPath ? (
        <Image src={mealPhotoSrc(photoPath)} alt="" fill sizes="56px" className="object-cover" />
      ) : (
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
          <path d="M4 3v5a3 3 0 0 0 6 0V3" />
          <path d="M7 3v18" />
          <path d="M17 21V3a4 4 0 0 0-3 4v6a1 1 0 0 0 1 1h2" />
        </svg>
      )}
    </span>
  );
}
