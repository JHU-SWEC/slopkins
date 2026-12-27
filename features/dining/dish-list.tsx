import Link from "next/link";
import { SerifScore } from "@/features/ranking/components/serif-score";
import { listBox } from "@/features/ranking/components/styles";
import { bandOf } from "@slopkins/core/ranking/score";
import { getHall } from "@slopkins/core/halls";
import type { DishListing } from "@slopkins/core/dining/queries";

/**
 * Dishes as hairline-split rows, like Slop of the Week: name in the serif,
 * hall and plate count under it, community score on the right. A row opens
 * its hall's menu until there's a dish page.
 */
export function DishList({ dishes }: { dishes: DishListing[] }) {
  return (
    <ul className={`overflow-hidden ${listBox}`}>
      {dishes.map((dish) => {
        const hall = dish.hallSlug ? getHall(dish.hallSlug) : undefined;
        const detail = [hall?.name, plates(dish.plates)].filter(Boolean).join(" · ");
        return (
          <li key={dish.id}>
            <Row href={hall ? `/dining/${hall.slug}` : undefined}>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[1.09rem] leading-tight text-pretty break-words">{dish.name}</p>
                <p className="text-[13px] text-gray-500">{detail}</p>
              </div>
              {dish.score !== null && (
                <SerifScore score={dish.score} sentiment={bandOf(dish.score)} className="text-[1.06rem]" />
              )}
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

function plates(n: number) {
  return n === 0 ? "Not ranked yet" : n === 1 ? "1 plate" : `${n} plates`;
}

/** A row's layout (here and in Slop of the Week); a link when it has somewhere to go. */
export function Row({ href, children }: { href?: string; children: React.ReactNode }) {
  const className = "flex items-center gap-3 px-4 py-3.5";
  return href ? (
    <Link href={href} className={`${className} transition hover:bg-gray-50`}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

/** Gray rows the shape of a DishList, while it loads. */
export function DishListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className={`animate-pulse ${listBox}`} aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          <div className="flex-1 space-y-2">
            <div className="h-4 w-2/3 rounded bg-gray-100" />
            <div className="h-3 w-1/3 rounded bg-gray-100" />
          </div>
          <div className="h-5 w-8 rounded bg-gray-100" />
        </div>
      ))}
    </div>
  );
}
