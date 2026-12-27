// Icons used in more than one place. One-off icons stay next to their use.

type IconProps = { className?: string; strokeWidth?: number };

function Icon({
  d,
  className = "size-4",
  strokeWidth = 1.8,
  viewBox = "0 0 24 24",
  filled = false,
}: IconProps & { d: string; viewBox?: string; filled?: boolean }) {
  return (
    <svg
      viewBox={viewBox}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={d} />
    </svg>
  );
}

export const ArrowRightIcon = (props: IconProps) => <Icon d="M5 12h14M13 6l6 6-6 6" {...props} />;
export const ArrowUpIcon = (props: IconProps) => <Icon d="M12 19V5M6 11l6-6 6 6" className="size-3.5" {...props} />;
export const CheckIcon = (props: IconProps) => <Icon d="M5 12.5l4.5 4.5L19 7.5" className="size-3" strokeWidth={3} {...props} />;
export const ChevronDownIcon = (props: IconProps) => (
  <Icon d="m4 6 4 4 4-4" viewBox="0 0 16 16" className="size-3.5" strokeWidth={1.5} {...props} />
);
export const CloseIcon = (props: IconProps) => <Icon d="M6 6l12 12M18 6 6 18" strokeWidth={1.6} {...props} />;

/** The Want to Try bookmark, filled once saved. */
export const BookmarkIcon = (props: IconProps & { filled: boolean }) => (
  <Icon
    d="M8.5 3h7A2.5 2.5 0 0 1 18 5.5V20.2a.6.6 0 0 1-.95.5L12 17l-5.05 3.7a.6.6 0 0 1-.95-.5V5.5A2.5 2.5 0 0 1 8.5 3Z"
    className="size-5"
    strokeWidth={2}
    {...props}
  />
);

/** The heart on a favorite dish, filled once it's one. */
export const FavoriteIcon = (props: IconProps & { filled: boolean }) => (
  <Icon
    d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"
    className="size-5"
    strokeWidth={2}
    {...props}
  />
);

/** The heart on a post or comment, filled once you like it. */
export const LikeIcon = (props: IconProps & { filled: boolean }) => (
  <Icon
    d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
    className="size-6"
    strokeWidth={1.5}
    {...props}
  />
);
