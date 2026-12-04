const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/**
 * One spot in a post's icon row, like Substack's: the like, comment, or
 * bookmark icon with its count just beside it, in the same quiet gray.
 * Spots sit a fixed gap apart (the row sets it); a spot with no count is
 * just the icon.
 *
 * `children` is the 44×44 icon button. Negative side margins shrink it to
 * the icon's width in the layout, so the first icon lines up with the text
 * above and the count sits close; the rest of its tap area overlaps the
 * space around it. `end` puts the spot at the right end of the row, with the
 * count before the icon. Screen readers get the count from the button's
 * label, not this number.
 */
export function ActionSlot({
  count,
  end = false,
  children,
}: {
  count: number;
  end?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex shrink-0 items-center gap-2.5 [&>:first-child]:-mx-2.5 ${end ? "ml-auto flex-row-reverse" : ""}`}>
      {children}
      {count > 0 && (
        <span aria-hidden="true" className="pointer-events-none text-base text-gray-500 tabular-nums">
          {compact.format(count)}
        </span>
      )}
    </div>
  );
}
