"use client";

import { useEffect, useState } from "react";

export type FollowKind = "followers" | "following";

type Tab = { id: FollowKind; label: string; panel: React.ReactNode };

/**
 * Followers / Following tabs. Both lists are rendered on the server and passed
 * in, so switching is instant (like the profile's tabs). The URL still follows
 * the open tab, /u/<username>/followers or /following, so links, refresh and
 * Back land on the same tab; replaceState swaps it without a new history entry.
 */
export function FollowTabs({ username, initial, tabs }: { username: string; initial: FollowKind; tabs: Tab[] }) {
  const [activeId, setActiveId] = useState(initial);
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  function open(id: FollowKind) {
    setActiveId(id);
    window.history.replaceState(null, "", `/u/${encodeURIComponent(username)}/${id}`);
  }

  // Keep the browser tab title in step with the open tab (each route sets its own on load).
  useEffect(() => {
    document.title = `${activeId === "followers" ? "Followers" : "Following"} · Slopkins`;
  }, [activeId]);

  return (
    <>
      {/* Same underline tabs as the profile (ProfileTabs). */}
      <div role="tablist" aria-label="Followers and following" className="mt-5 flex border-b border-gray-200 text-sm font-semibold">
        {tabs.map((tab) => {
          const selected = tab.id === active.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              onClick={() => open(tab.id)}
              className={`-mb-px flex-1 cursor-pointer whitespace-nowrap border-b-2 px-2 py-3 transition ${
                selected ? "border-gray-900 text-gray-900" : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${active.id}`} aria-labelledby={`tab-${active.id}`} className="mt-2">
        {active.panel}
      </div>
    </>
  );
}
