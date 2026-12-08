export function DeveloperBadge({ insideLink = false }: { insideLink?: boolean }) {
  return (
    <span
      tabIndex={insideLink ? undefined : 0}
      role="img"
      aria-label="Slopkins Dev"
      className="group/dev relative inline-grid size-6 shrink-0 place-items-center rounded-full border-2 border-slopkins-blue align-middle text-[11px] leading-none text-slopkins-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <span aria-hidden="true">★</span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-full z-40 mb-1.5 whitespace-nowrap rounded-full border border-slopkins-blue/25 bg-background px-2.5 py-1 text-xs font-medium leading-none opacity-0 shadow-sm transition-opacity duration-150 group-hover/dev:opacity-100 group-focus/dev:opacity-100 group-focus-visible/person:opacity-100 motion-reduce:transition-none"
      >
        Slopkins Dev
      </span>
    </span>
  );
}
