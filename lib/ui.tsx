import Link from "next/link";

// The app's shared look: page titles, buttons and empty states. Use these
// instead of writing the classes again, so every screen matches.

/** A page's main heading (h1). Same size and color on every page, in both themes. */
export const PAGE_TITLE = "text-2xl font-bold tracking-tight text-heritage-blue dark:text-white";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "lg" | "sm";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  /** The one main action on a screen. */
  primary: "bg-brand text-on-brand hover:bg-brand/90 disabled:hover:bg-brand",
  /** A second choice beside a primary one (Cancel, Back, View feed). */
  secondary:
    "border border-gray-200 bg-white text-heritage-blue hover:bg-gray-50 disabled:hover:bg-white dark:text-white",
  /** Low-emphasis actions with no box until hovered. */
  ghost: "text-gray-600 hover:bg-gray-100 disabled:hover:bg-transparent",
  /** Destructive confirmations (Delete). */
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:hover:bg-red-600",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  /** Full-size: page and dialog-footer actions on phones. */
  lg: "min-h-12 px-5 py-3",
  /** Compact: dialog buttons, toolbars, rows. */
  sm: "min-h-10 px-4 py-2 text-sm",
};

/**
 * Classes for a rectangular button or button-styled link. Every button has the
 * same corner radius (rounded-xl, a step under the cards' rounded-2xl), weight,
 * hover and disabled state. Round icon buttons and chips stay rounded-full.
 */
export function button(
  variant: ButtonVariant = "primary",
  { size = "lg", full = false }: { size?: ButtonSize; full?: boolean } = {},
) {
  return [
    full ? "flex w-full" : "inline-flex",
    "items-center justify-center gap-2 rounded-xl text-center font-semibold transition",
    "disabled:cursor-not-allowed disabled:opacity-50",
    BUTTON_SIZES[size],
    BUTTON_VARIANTS[variant],
  ].join(" ");
}

export type EmptyAction = { label: string; href: string };

/**
 * What a page, tab or list shows when there's nothing in it: a quiet dashed
 * box with one short message and at most one next step.
 */
export function EmptyState({
  children,
  action,
  className = "",
}: {
  children: React.ReactNode;
  action?: EmptyAction;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border-2 border-dashed border-gray-200 px-6 py-8 text-center dark:border-white/15 ${className}`}
    >
      <p className="text-sm text-gray-500 dark:text-white/60">{children}</p>
      {action && (
        <Link
          href={action.href}
          className="mt-3 inline-block text-sm font-semibold text-brand transition hover:text-brand/80"
        >
          {action.label} ›
        </Link>
      )}
    </div>
  );
}
