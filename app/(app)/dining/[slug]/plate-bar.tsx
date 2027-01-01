import Link from "next/link";
import { LogInLink } from "@/features/auth-social/log-in-link";
import { ArrowRightIcon } from "@/lib/icons";
import { SideColumn } from "@/lib/ui";
import { formatDay } from "@slopkins/core/dates";
import { plateSentence } from "@slopkins/core/dining/sections";
import type { HallSlug } from "@slopkins/core/halls";
import type { MenuDish } from "@slopkins/core/menu-types";
import { CloseMealLogGuide, StartMealLogButton, useMealLogGuide, type useEntryPulse } from "../../meal-log-guide";

/**
 * Your plate. Phones and small laptops: a bar pinned to the bottom with the
 * sentence and "Rate →" (to /rank; nothing is saved until it's ranked there).
 * Wide screens: the menu's right-hand column, with each pick listed.
 */
export function PlateBar({
  hallSlug,
  signedIn,
  picks,
  calories,
  canLog,
  isToday,
  date,
  hallName,
  mealLabel,
  busy,
  busyLabel,
  onNext,
  onRemove,
  onPresets,
  pulse,
}: {
  hallSlug: HallSlug;
  signedIn: boolean;
  picks: MenuDish[];
  calories: number | null;
  canLog: boolean;
  isToday: boolean;
  date: string;
  hallName: string;
  mealLabel: string | null;
  busy: boolean;
  busyLabel: string | null;
  onNext: () => void;
  onRemove: (dish: MenuDish) => void;
  /** Opens your presets; given only while you can log a plate. */
  onPresets?: () => void;
  pulse: ReturnType<typeof useEntryPulse>;
}) {
  const { active } = useMealLogGuide();
  const empty = picks.length === 0;
  // Nothing picked: a "+" to start, then what to do.
  if (empty && !active) return <StartMealLogButton {...pulse} />;

  const note = busyLabel ?? (calories !== null ? `About ${calories} cal` : null);
  const weekday = formatDay(date, { weekday: "long", month: undefined, day: undefined });
  const instructions = !canLog ? (
    <>
      <p className="flex-1 font-serif text-[1.09rem] leading-tight text-gray-500">{weekday}&apos;s menu.</p>
      <Link
        href={`/dining/${hallSlug}`}
        className="flex h-12 shrink-0 items-center rounded-full border border-gray-300 px-5 text-[15px] transition hover:bg-gray-100"
      >
        Back to today
      </Link>
    </>
  ) : !signedIn ? (
    <>
      <p className="flex-1 font-serif text-[1.09rem] leading-tight text-gray-500">Log in to rank what you had.</p>
      <LogInLink className="flex h-12 shrink-0 items-center rounded-full bg-foreground px-6 text-[15px] text-background transition hover:opacity-85">
        Log in
      </LogInLink>
    </>
  ) : (
    <>
      <div className="min-w-0 flex-1" role="status">
        <p className="font-serif text-lg font-bold leading-tight">What did you eat?</p>
        <p className="mt-1 text-sm">Tap dishes on the menu to add them to your plate.</p>
      </div>
      {onPresets && (
        <button
          type="button"
          onClick={onPresets}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-slopkins-blue/30 bg-background px-3.5 text-[14px] transition hover:bg-gray-100"
        >
          <PresetsIcon />
          Presets
        </button>
      )}
    </>
  );

  return (
    <>
      {/* Phones and narrower laptops. */}
      <div
        data-tour="review-meal"
        className={`fixed inset-x-0 bottom-16 z-30 border-t px-4 py-3 md:bottom-0 md:left-[72px] lg:left-52 xl:hidden ${empty ? "border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))]" : "border-gray-200 bg-background"}`}
      >
        <div className="mx-auto flex max-w-[37.5rem] items-center gap-4">
          {empty ? instructions : (
            <>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[1.09rem] leading-[1.15] text-pretty">
                  {plateSentence(picks.map((dish) => dish.name))}
                </p>
                {note && <p className="mt-0.5 text-[13px] text-gray-500">{note}</p>}
              </div>
              {onPresets && (
                <button
                  type="button"
                  onClick={onPresets}
                  disabled={busy}
                  aria-label="Presets"
                  className="grid size-11 shrink-0 place-items-center rounded-full border border-gray-300 transition hover:bg-gray-100 disabled:opacity-30"
                >
                  <PresetsIcon />
                </button>
              )}
              <button
                type="button"
                onClick={onNext}
                disabled={busy}
                aria-label="Rate this plate"
                className="flex h-[52px] shrink-0 items-center gap-2 rounded-full bg-slopkins-blue pl-5 pr-4 text-[15px] text-on-slopkins-blue transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
              >
                Rate
                <ArrowRightIcon className="size-[18px]" />
              </button>
            </>
          )}
          {empty && <CloseMealLogGuide stopPulse={pulse.stopPulse} />}
        </div>
      </div>

      {/* Wide screens: the guide and plate sit beside the menu. */}
      {empty ? (
        <SideColumn>
          <aside className="sticky top-8 rounded-xl border border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))] p-4">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{instructions}</div>
              <CloseMealLogGuide stopPulse={pulse.stopPulse} />
            </div>
          </aside>
        </SideColumn>
      ) : (
        <SideColumn>
          <aside
            aria-label="Your plate"
            className="sticky top-8 flex max-h-[calc(100vh-4rem)] flex-col overflow-y-auto rounded-xl bg-gray-50 p-5"
          >
            <p className="text-[13px] text-gray-500">
              {isToday ? "Your plate" : `Your plate · ${weekday}`} · {hallName}
              {mealLabel ? ` · ${mealLabel}` : ""}
            </p>
            <ul className="mt-3">
              {picks.map((dish) => (
                <li key={dish.id} className="flex items-center gap-2 border-b border-gray-300/50 py-2">
                  <span className="min-w-0 flex-1 text-[15px]">{dish.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemove(dish)}
                    aria-label={`Take ${dish.name} off your plate`}
                    className="-mr-2 grid size-8 place-items-center rounded-full text-gray-400 hover:text-foreground"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            {note && <p className="mt-3 text-[13px] text-gray-500">{note}</p>}
            {onPresets && (
              <button
                type="button"
                onClick={onPresets}
                disabled={busy}
                className="mt-4 flex items-center gap-1.5 self-start text-sm text-gray-600 hover:text-foreground disabled:opacity-30"
              >
                <PresetsIcon />
                Presets · save this plate
              </button>
            )}
            <button
              type="button"
              onClick={onNext}
              disabled={busy}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-full bg-slopkins-blue text-[15px] text-on-slopkins-blue transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
            >
              Rate
              <ArrowRightIcon />
            </button>
          </aside>
        </SideColumn>
      )}
    </>
  );
}

/** Stacked plates: a preset is a plate kept for later. */
function PresetsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
      <path d="M12 4 3 8.5l9 4.5 9-4.5L12 4Z" />
      <path d="m3 12.5 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  );
}
