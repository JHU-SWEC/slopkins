import Image from "next/image";

// Round profile picture. Shows the first letter of the name if there's no photo.
export function Avatar({
  src,
  name,
  size,
  eager = false,
  className,
}: {
  /** Full image URL (see avatarSrc in shared.ts), or null for no photo. */
  src: string | null;
  name: string;
  size: number;
  /** Load right away (for the big photo at the top of a page). */
  eager?: boolean;
  /**
   * Size it with classes instead (e.g. "size-20 md:size-28 text-[2rem]"), for a
   * photo that grows on bigger screens. `size` is then the largest it gets.
   */
  className?: string;
}) {
  const sized = className ? undefined : { width: size, height: size };
  if (src) {
    return (
      <Image
        src={src}
        alt={`${name}'s profile picture`}
        width={size}
        height={size}
        loading={eager ? "eager" : undefined}
        className={`rounded-full bg-white object-cover ${className ?? ""}`}
        style={sized}
      />
    );
  }
  const initial = name.replace(/^@/, "").charAt(0) || "?";
  return (
    <div
      role="img"
      aria-label={`${name} has no profile picture`}
      className={`flex items-center justify-center rounded-full bg-panel font-serif uppercase text-gray-600 ${className ?? ""}`}
      style={sized && { ...sized, fontSize: size * 0.4 }}
    >
      {initial}
    </div>
  );
}
