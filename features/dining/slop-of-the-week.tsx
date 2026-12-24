import Link from "next/link";
import { connection } from "next/server";
import { SerifScore } from "@/features/ranking/components/serif-score";
import { listBox } from "@/features/ranking/components/styles";
import { bandOf } from "@slopkins/core/ranking/score";
import { createClient } from "@/lib/supabase/server";
import { awardRows, awardsWeek, getWeeklyAwards } from "@slopkins/core/dining/queries";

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
  const rows = awardRows(awards);
  const week = awardsWeek(awards);
  if (rows.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="shrink-0 font-serif text-[1.2rem] leading-none">Slop of the Week</h2>
        {/* On phones this wraps between its two halves, never inside the dates. */}
        <p className="text-right text-sm text-gray-500">
          <span className="whitespace-nowrap">
            {week.ends} ·
          </span>{" "}
          <span className="whitespace-nowrap">{week.range}</span>
        </p>
      </div>
      <ul className={`mt-3 overflow-hidden ${listBox}`}>
        {rows.map(({ label, emoji, award, detail, hallSlug }) => (
          <li key={label}>
            <Row href={hallSlug && `/dining/${hallSlug}`}>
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
