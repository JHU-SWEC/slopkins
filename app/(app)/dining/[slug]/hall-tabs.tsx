"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { halls } from "@/lib/halls";

/**
 * The halls as the page's title: big serif words, the current one in ink.
 * A size down on phones so all four fit; it scrolls sideways only on the narrowest.
 * Keeps the picked day. On phones it starts below the floating bell/menu row.
 * The current hall comes from the URL, so the loading state right after a tap
 * already shows the new hall in ink instead of flashing all three gray.
 */
export function HallTabs({ date }: { date: string | null }) {
  const { slug } = useParams<{ slug: string }>();
  return (
    <nav
      aria-label="Dining hall"
      className="-mx-4 mt-5 flex items-baseline gap-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:gap-5 md:mt-0 md:px-0"
    >
      {halls.map((hall) => (
        <Link
          key={hall.slug}
          href={date ? `/dining/${hall.slug}?date=${date}` : `/dining/${hall.slug}`}
          aria-current={hall.slug === slug ? "page" : undefined}
          className={`whitespace-nowrap py-1 font-serif text-[1.7rem] leading-none tracking-tight transition-colors md:text-[2.1rem] ${
            hall.slug === slug ? "text-foreground" : "text-gray-300 hover:text-gray-500"
          }`}
        >
          {hall.name}
        </Link>
      ))}
    </nav>
  );
}
