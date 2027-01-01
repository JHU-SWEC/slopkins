"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { halls } from "@slopkins/core/halls";
import { useMealLogGuide } from "../../meal-log-guide";
import { ROW_FADE, useCurrentInView } from "./scroll-row";

/**
 * The halls as the page's title: big serif words, the current one in ink.
 * A size down on phones, where they still don't all fit: the row scrolls
 * sideways, faded at the right edge, with the current hall kept in view.
 * Keeps the picked day, also past a hall whose menu has no days (the BLC
 * cafe); MenuPicker keeps the picked meal. Sits under "All halls" (HallHeading).
 * The current hall comes from the URL, so the loading state right after a tap
 * already shows the new hall in ink instead of flashing all three gray.
 */
export function HallTabs({ date }: { date: string | null }) {
  const { slug } = useParams<{ slug: string }>();
  const row = useCurrentInView<HTMLElement>(slug);
  const { picked } = useMealLogGuide();
  const day = date ?? picked.day;
  return (
    <nav
      ref={row}
      aria-label="Dining hall"
      className={`-mx-4 mt-1 flex items-baseline gap-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:gap-5 md:px-0 ${ROW_FADE}`}
    >
      {halls.map((hall) => (
        <Link
          key={hall.slug}
          href={day ? `/dining/${hall.slug}?date=${day}` : `/dining/${hall.slug}`}
          aria-current={hall.slug === slug ? "page" : undefined}
          data-current={hall.slug === slug || undefined}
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
