import { isVerified } from "./shared";

/**
 * Instagram-style blue check shown after a verified person's name. Renders
 * nothing for everyone else, so it can go after any name. Sized in em, so it
 * matches the text it sits beside.
 */
export function VerifiedBadge({ username, className = "" }: { username: string; className?: string }) {
  if (!isVerified(username)) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label="Verified"
      className={`ml-[0.25em] inline-block size-[0.95em] shrink-0 align-[-0.12em] text-[#0095f6] ${className}`}
    >
      <title>Verified</title>
      <path
        fill="currentColor"
        d="M12 1.8A3.2 3.2 0 0 1 17.1 3.17A3.2 3.2 0 0 1 20.83 6.9A3.2 3.2 0 0 1 22.2 12A3.2 3.2 0 0 1 20.83 17.1A3.2 3.2 0 0 1 17.1 20.83A3.2 3.2 0 0 1 12 22.2A3.2 3.2 0 0 1 6.9 20.83A3.2 3.2 0 0 1 3.17 17.1A3.2 3.2 0 0 1 1.8 12A3.2 3.2 0 0 1 3.17 6.9A3.2 3.2 0 0 1 6.9 3.17A3.2 3.2 0 0 1 12 1.8Z"
      />
      <path d="M7.6 12.3l3 3 5.8-6.1" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
