import Link from "next/link";
import { getHall } from "@/lib/halls";
import type { RawMeatAlert } from "./queries";

// The red "Raw meat reported" box. On a hall's menu it lists that hall's
// reported dishes; on the All halls page (showHall) it lists every hall's,
// each linking to that hall's menu. Shows nothing when there are no reports.
export function RawMeatAlerts({
  alerts,
  title,
  showHall = false,
}: {
  alerts: RawMeatAlert[];
  title: string;
  showHall?: boolean;
}) {
  if (alerts.length === 0) return null;

  return (
    <section
      role="alert"
      aria-label={title}
      className="mt-4 rounded-2xl border border-disliked/30 bg-disliked/10 px-4 py-3 text-[15px]"
    >
      <h2 className="flex items-center gap-2 font-semibold text-disliked">
        <WarningIcon />
        {title}
      </h2>
      <ul className="mt-2 space-y-1.5">
        {alerts.map((alert) => {
          const where = [showHall ? alert.hallName : null, tabLabel(alert)].filter(Boolean).join(" · ");
          const line = (
            <>
              <span className="font-semibold">{alert.dishName}</span>
              {where && <span className="text-gray-600 dark:text-white/70"> · {where}</span>}
              <span className="block text-[13px] text-gray-500 dark:text-white/60">
                {alert.reportCount === 1 ? "1 report" : `${alert.reportCount} reports`} · last at{" "}
                {clockTime(alert.lastReportedAt)}
              </span>
            </>
          );
          return (
            <li key={`${alert.hallSlug}-${alert.menuTypeSlug}-${alert.foodId}`}>
              {showHall ? (
                <Link href={`/dining/${alert.hallSlug}`} className="block hover:underline">
                  {line}
                </Link>
              ) : (
                line
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[13px] text-gray-500 dark:text-white/60">
        Reported by students. If you&apos;re served raw meat, don&apos;t eat it and tell dining staff.
      </p>
    </section>
  );
}

/** "Lunch", or a Levering kitchen / student center stall's name. */
function tabLabel(alert: RawMeatAlert): string | null {
  return getHall(alert.hallSlug)?.menus.find((m) => m.menuTypeSlug === alert.menuTypeSlug)?.label ?? null;
}

/** "12:40 PM", Baltimore time. */
function clockTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  }).format(new Date(iso));
}

export function WarningIcon({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

// Under the red box on today's menu (or alone when nothing's reported yet):
// how to report, since the button is inside each dish's panel.
export function RawMeatHint() {
  return (
    <p className="mt-3 flex items-center gap-1.5 text-[13px] text-gray-500 dark:text-white/60">
      <WarningIcon className="size-3.5 shrink-0" />
      Got raw meat? Tap ⋯ on the dish and choose &ldquo;Report raw meat.&rdquo;
    </p>
  );
}
