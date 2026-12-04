import Link from "next/link";
import { connection } from "next/server";
import { SerifScore } from "@/features/ranking/components/serif-score";
import { listBox } from "@/features/ranking/components/styles";
import { bandOf, formatScore } from "@/features/ranking/score";
import { createClient } from "@/lib/supabase/server";
import { formatDay, todayISO } from "@/lib/dates";
import { getWeeklyAwards, type Award } from "./queries";

/** "Nov 29 – Dec 5", or "Dec 6 – 12" within one month. */
function weekRange(start: string, end: string): string {
  const sameMonth = start.slice(5, 7) === end.slice(5, 7);
  return `${formatDay(start, { weekday: undefined })} – ${formatDay(end, { weekday: undefined, month: sameMonth ? undefined : "short" })}`;
}

function plates(n: number) {
  return n === 1 ? "1 plate" : `${n} plates`;
}

/**
 * This week's best dish, worst dish ("slop of the week"), most divisive dish
 * and top hall, from everyone's rankings. Top hall opens that hall's menu.
 * Rows without enough plates are left out, and the card hides when none
 * qualify. Weeks run Sunday to Saturday; until this week has a winner, it
 * shows last week's. Render in Suspense.
 */
export default async function SlopOfTheWeek() {
  // Reads today's date, which needs a real request.
  await connection();
  const awards = await getWeeklyAwards(await createClient());
  if (!awards) return null;

  // Only Top hall links (to its menu). Dish rows stay plain until there's a
  // dish page to open, e.g. its photos.
  const rows: { label: string; emoji: string; award: Award; detail: string; href?: string }[] = [];
  if (awards.best) rows.push({ label: "Best dish", emoji: "🏆", award: awards.best, detail: dishDetail(awards.best) });
  if (awards.slop)
    rows.push({ label: "Slop of the week", emoji: "🗑️", award: awards.slop, detail: dishDetail(awards.slop) });
  if (awards.divisive)
    rows.push({
      label: "Most divisive",
      emoji: "🌶️",
      award: awards.divisive,
      detail: [`Rated ${formatScore(awards.divisive.low)} to ${formatScore(awards.divisive.high)}`, awards.divisive.hall]
        .filter(Boolean)
        .join(" · "),
    });
  if (awards.topHall)
    rows.push({
      label: "Top hall",
      emoji: "🏟️",
      award: awards.topHall,
      detail: plates(awards.topHall.plates),
      href: awards.topHall.hallSlug ? `/dining/${awards.topHall.hallSlug}` : undefined,
    });
  if (rows.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="shrink-0 font-serif text-[1.2rem] leading-none">Slop of the Week</h2>
        {/* On phones this wraps between its two halves, never inside the dates. */}
        <p className="text-right text-sm text-gray-500">
          <span className="whitespace-nowrap">
            {awards.lastWeek ? "Last week" : awards.end === todayISO() ? "Ends today" : "Ends Saturday"} ·
          </span>{" "}
          <span className="whitespace-nowrap">{weekRange(awards.start, awards.end)}</span>
        </p>
      </div>
      <ul className={`mt-3 overflow-hidden ${listBox}`}>
        {rows.map(({ label, emoji, award, detail, href }) => (
          <li key={label}>
            <Row href={href}>
              <span aria-hidden className="w-8 shrink-0 text-center text-2xl">
                {emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-gray-500">{label}</p>
                <p className="font-serif text-[1.09rem] leading-tight text-pretty break-words">{award.name}</p>
                <p className="text-[13px] text-gray-500">{detail}</p>
              </div>
              <SerifScore score={award.score} sentiment={bandOf(award.score)} className="text-[1.06rem]" />
            </Row>
          </li>
        ))}
      </ul>
    </section>
  );
}

function dishDetail(award: Award) {
  return [award.hall, plates(award.plates)].filter(Boolean).join(" · ");
}

/** A row's layout; a link when it has somewhere to go. */
function Row({ href, children }: { href?: string; children: React.ReactNode }) {
  const className = "flex items-center gap-3 px-4 py-3.5";
  return href ? (
    <Link href={href} className={`${className} transition hover:bg-gray-50`}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}
