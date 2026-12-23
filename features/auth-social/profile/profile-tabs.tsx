"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { ProfileTab } from "@slopkins/core/profile/queries";

export type { ProfileTab };

const TABS = [
  { id: "activity", label: "Activity" },
  { id: "rankings", label: "Rankings" },
  { id: "want-to-try", label: "Want to Try" },
] as const satisfies { id: ProfileTab; label: string }[];

export function ProfileTabs({ active, path, children }: { active: ProfileTab; path: string; children: ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.slice(1);
      if (TABS.some((tab) => tab.id === hash)) {
        router.replace(hash === "activity" ? path : `${path}?tab=${hash}`, { scroll: false });
      }
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, [path, router]);

  return (
    <>
      <div data-tour="profile-tabs" className="sticky top-0 z-10 -mx-4 mt-6 border-b border-gray-200 bg-background px-4">
        <nav aria-label="Profile" className="flex text-sm font-semibold">
          {TABS.map((tab) => (
            <Link key={tab.id} href={tab.id === "activity" ? path : `${path}?tab=${tab.id}`}
              scroll={false} prefetch={false} aria-current={tab.id === active ? "page" : undefined}
              className={`-mb-px flex-1 whitespace-nowrap border-b-2 px-2 py-3 text-center transition ${
                tab.id === active ? "border-slopkins-blue text-gray-900" : "border-transparent text-gray-400 hover:text-gray-600"
              }`}>
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="mt-4">{children}</div>
    </>
  );
}
