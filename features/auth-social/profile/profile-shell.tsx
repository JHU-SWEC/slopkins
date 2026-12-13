import Link from "next/link";
import { PAGE_TITLE, button } from "@/lib/ui";

// Gray placeholder blocks shown for a split second while a profile loads.
export function ProfileSkeleton() {
  return (
    <div className="winter-flush animate-pulse pt-6 md:pt-0" aria-label="Loading profile">
      <div className="h-72 rounded-3xl bg-gray-100" />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 rounded-2xl bg-gray-100" />
        ))}
      </div>
      <div className="mt-6 h-72 rounded-3xl bg-gray-100" />
    </div>
  );
}

// A friendly message card, e.g. "Profile not found".
export function ProfileMessage({
  title,
  body,
  linkHref,
  linkLabel,
}: {
  title: string;
  body: string;
  linkHref: string;
  linkLabel: string;
}) {
  return (
    <div className="py-16 text-center">
      <h1 className={PAGE_TITLE}>{title}</h1>
      <p className="mt-2 text-gray-500">{body}</p>
      <Link
        href={linkHref}
        className={`mt-6 ${button()}`}
      >
        {linkLabel}
      </Link>
    </div>
  );
}
