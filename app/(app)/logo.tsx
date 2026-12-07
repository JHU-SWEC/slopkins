/**
 * The Slopkins logo (the stacked "SLOP / KINS"). public/logo.png is white on
 * transparent and used as a mask for the theme's Slopkins blue.
 * Size it with a height class (h-14, h-8, …).
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Slopkins"
      className={`winter-logo relative block aspect-[405/300] ${className}`}
    >
      <span className="absolute inset-0 bg-slopkins-blue mask-[url(/logo.png)] mask-contain mask-no-repeat" />
    </span>
  );
}
