"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginPath } from "./return-path";

/** A link to log in that brings you back to the page it's on. */
export function LogInLink({ onNavigate, ...props }: Omit<React.ComponentProps<typeof Link>, "href">) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href="/login"
      onNavigate={(event) => {
        onNavigate?.(event);
        // Read on the tap rather than with usePathname, which would keep the
        // pages this is on from being prepared ahead of time.
        event.preventDefault();
        router.push(loginPath(window.location.pathname + window.location.search));
      }}
    />
  );
}
