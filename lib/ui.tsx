import Link from "next/link";

// The app's shared look: page titles, buttons and empty states. Use these
// instead of writing the classes again, so every screen matches.

/** A page's main heading (h1): the display serif, same size on every page. */
export const PAGE_TITLE = "font-serif text-[2.06rem] font-normal leading-none text-foreground";

/** A form's text box: a thin gray border that darkens on focus, no glow. */
export const INPUT =
  "mt-1.5 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-heritage-blue placeholder:text-gray-400 transition focus:border-gray-400 focus:outline-none dark:text-white";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "lg" | "sm";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  /** The one main action on a screen. */
  primary: "bg-brand text-on-brand hover:bg-brand/85 disabled:hover:bg-brand",
  /** A second choice beside a primary one (Cancel, Back, View feed). */
  secondary:
    "border border-gray-300 bg-transparent text-foreground hover:bg-gray-100 disabled:hover:bg-transparent",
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
 * Classes for a button or button-styled link: a pill, ink on paper for the
 * main action and a thin outline for the rest. Every button shares the shape,
 * weight, hover and disabled state.
 */
export function button(
  variant: ButtonVariant = "primary",
  { size = "lg", full = false }: { size?: ButtonSize; full?: boolean } = {},
) {
  return [
    full ? "flex w-full" : "inline-flex",
    "items-center justify-center gap-2 rounded-full text-center font-medium transition",
    "disabled:cursor-not-allowed disabled:opacity-50",
    BUTTON_SIZES[size],
    BUTTON_VARIANTS[variant],
  ].join(" ");
}

export type EmptyAction = { label: string; href: string };

/**
 * What a page, tab or list shows when there's nothing in it: one quiet line
 * of text and at most one next step, no box.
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
      className={`border-y border-gray-200 px-6 py-10 text-center ${className}`}
    >
      <p className="font-serif text-xl leading-tight text-gray-500">{children}</p>
      {action && (
        <Link
          href={action.href}
          className="mt-4 inline-block text-sm text-foreground underline decoration-gray-300 underline-offset-4 transition hover:decoration-foreground"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

/**
 * Puts a page's own content in the layout's right-hand column (Menus' "Your
 * plate"), for content that lives inside the page's client state. The page's
 * root needs `relative`, and PageRail must leave that route's column empty.
 * Wide screens (xl) only; its content can be sticky.
 */
export function SideColumn({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-y-0 left-[calc(100%+3rem)] hidden w-[17rem] xl:block">{children}</div>;
}
