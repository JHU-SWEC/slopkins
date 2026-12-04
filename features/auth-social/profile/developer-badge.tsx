export function DeveloperBadge({ insideLink = false }: { insideLink?: boolean }) {
  return (
    <span
      tabIndex={insideLink ? undefined : 0}
      role="img"
      aria-label="Slopkins Dev"
      className="group/dev relative inline-flex size-6 shrink-0 align-middle focus-visible:rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 z-10 flex w-6 items-center overflow-hidden rounded-full border-2 border-slopkins-blue text-slopkins-blue transition-[width] duration-200 ease-out group-hover/dev:w-24 group-focus/dev:w-24 group-focus-visible/person:w-24 motion-reduce:transition-none"
      >
        <span className="absolute inset-0 grid place-items-center text-[11px] leading-none group-hover/dev:invisible group-focus/dev:invisible group-focus-visible/person:invisible">
          ★
        </span>
        <span className="invisible w-24 shrink-0 whitespace-nowrap text-center font-sans text-xs font-medium leading-none group-hover/dev:visible group-focus/dev:visible group-focus-visible/person:visible">
          Slopkins Dev
        </span>
      </span>
    </span>
  );
}
