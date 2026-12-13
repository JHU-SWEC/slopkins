"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  NewActivityBadge,
  notificationsLabel,
  useNewActivityCount,
} from "@/features/auth-social/activity/new-count";
import { NotificationsPanel } from "@/features/auth-social/activity/notifications-panel";
import { startTour } from "@/features/tour/Tour";
import { Logo } from "./logo";
import { useMealLogGuide } from "./meal-log-guide";
import { MenuIcon, SettingsMenu } from "./settings-menu";

// Outline icons, 24×24, stroked in the tab's text color.
const tabs: { href: string; label: string; laptopOnly?: boolean; icon: React.ReactNode }[] = [
  {
    href: "/feed",
    label: "Home",
    // House: the home screen.
    icon: (
      <>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
      </>
    ),
  },
  {
    href: "/explore",
    label: "Explore",
    // Magnifying glass.
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
  },
  {
    href: "/dining",
    label: "Menus",
    // Fork and knife: today's dining hall menus.
    icon: (
      <>
        <path d="M7 3v18" />
        <path d="M4 3v5a3 3 0 0 0 6 0V3" />
        <path d="M17 21V3c-2.2 0-4 2.5-4 6.5 0 2.5 1.5 4 4 4" />
      </>
    ),
  },
  {
    href: "/activity",
    label: "Notifications",
    // Phones have the bell in the top right instead.
    laptopOnly: true,
    // Bell.
    icon: (
      <>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </>
    ),
  },
  {
    href: "/profile",
    label: "Profile",
    // Person.
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
];

/**
 * Tapping the tab for the page you're already on scrolls it back to the top
 * (like Instagram, X and iOS tab bars) instead of doing nothing. Off the
 * tab's own page (e.g. a hall's menu under Menus) it navigates as usual.
 */
function scrollToTopIfHere(pathname: string | undefined, href: string) {
  return (event: React.MouseEvent) => {
    if (pathname !== href) return;
    event.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
}

export function BottomNav() {
  const pathname = usePathname();
  return <NavLinks pathname={pathname} />;
}

// Shared look for every sidebar row (tabs and the two buttons at the bottom).
const ROW =
  "flex h-full items-center justify-center transition md:h-12 md:w-full md:justify-start md:gap-4 md:rounded-xl md:px-3 md:hover:bg-gray-100";
const LABEL =
  "hidden whitespace-nowrap text-[15px] opacity-0 transition-opacity duration-200 md:inline md:group-hover/nav:opacity-100 md:group-has-[:focus-visible]/nav:opacity-100 lg:opacity-100";

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-6 w-6 shrink-0"
    >
      {children}
    </svg>
  );
}

/** The current tab: a small dot that matches the icon. */
function ActiveDot() {
  return <span aria-hidden="true" className="absolute -bottom-2 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />;
}

function DesktopLogMeal({ pathname }: { pathname?: string }) {
  const { active, setActive } = useMealLogGuide();
  const onMenu = pathname === "/dining" || pathname?.startsWith("/dining/");
  const content = (
    <>
      <span className="relative">
        <Icon><path d="M12 5v14M5 12h14" /></Icon>
      </span>
      <span aria-hidden="true" className={LABEL}>
        Log Meal
      </span>
    </>
  );

  return (
    <li className="hidden md:block">
      {onMenu ? (
        <button
          type="button"
          aria-label="Log Meal"
          aria-pressed={active}
          className={`${ROW} cursor-pointer border border-slopkins-blue bg-white text-slopkins-blue transition-colors hover:bg-slopkins-blue hover:text-on-slopkins-blue md:hover:bg-slopkins-blue`}
          onClick={() => {
            if (!active) setActive(true);
          }}
        >
          {content}
        </button>
      ) : (
        <Link
          href="/dining"
          data-tour="log-meal"
          aria-label="Log Meal"
          className={`${ROW} border border-slopkins-blue bg-white text-slopkins-blue transition-colors hover:bg-slopkins-blue hover:text-on-slopkins-blue md:hover:bg-slopkins-blue`}
          onNavigate={() => setActive(true)}
        >
          {content}
        </Link>
      )}
    </li>
  );
}

// Rendered without an active tab while the pathname is unknown.
// Phones: a bar of icons along the bottom (the bell, tutorial, and settings
// buttons float in the top right). Laptops (md and up): a slim column of
// icons down the left edge that widens on hover to show each name. It slides
// over the page rather than pushing it, and only the button groups catch the
// pointer, so it closes as soon as you move off. Keyboard focus holds it open.
// Tabs start at the top, under the logo, like Substack and Notion.
// Wide laptops (lg and up): always open, names showing; the page makes room.
export function NavLinks({ pathname }: { pathname?: string }) {
  // Laptops: the bell opens a slide-out panel instead of the /activity page.
  // Remembering the page it opened on closes it when you go somewhere else.
  const [panelOpenOn, setPanelOpenOn] = useState<string | null>(null);
  const here = pathname ?? "";
  const panelOpen = panelOpenOn === here;
  // Shared desktop and mobile bell count.
  const newCount = useNewActivityCount();

  return (
    <>
    {/* Phones, winter skin: the logo sits centered under the string of lights, in the same spot on every page. */}
    <Link
      href="/feed"
      aria-label="Slopkins home"
      className="winter-mobile-logo absolute top-0 left-1/2 z-30 -translate-x-1/2 pt-[18px]"
    >
      <Logo className="h-8" />
    </Link>
    <nav
      data-tour="tabs"
      // The notifications panel replaces the sidebar while it's open (laptops only;
      // phones never open it). Closing the panel brings the sidebar back.
      className={`group/nav fixed inset-x-0 bottom-0 z-40 h-16 border-t border-gray-200 bg-background md:pointer-events-none md:inset-x-auto md:inset-y-0 md:left-0 md:flex md:h-auto md:w-[72px] md:flex-col md:overflow-hidden md:border-t-0 md:pt-24 md:bg-transparent! md:transition-[width] md:duration-200 md:hover:w-52 md:has-[:focus-visible]:w-52 lg:w-52 ${
        panelOpen ? "md:hidden" : ""
      }`}
    >
      <ul className="pointer-events-auto mx-auto flex h-full max-w-2xl md:mx-0 md:h-auto md:max-w-none md:flex-col md:gap-1 md:px-3">
        {tabs.map((tab) => {
          const isBell = tab.href === "/activity";
          const active = isBell ? panelOpen || (!panelOpenOn && pathname?.startsWith(tab.href)) : !panelOpen && pathname?.startsWith(tab.href);
          const color = active
            ? "text-slopkins-blue"
            : "text-gray-500 hover:text-gray-700";
          if (isBell) {
            return (
              <li key={tab.href} className="hidden md:block">
                <button
                  type="button"
                  onClick={() => setPanelOpenOn(panelOpen ? null : here)}
                  data-tour={`tab-${tab.label.toLowerCase()}`}
                  aria-label={notificationsLabel(newCount)}
                  aria-expanded={panelOpen}
                  className={`${ROW} cursor-pointer ${color}`}
                >
                  <span className="relative">
                    <Icon>{tab.icon}</Icon>
                    <NewActivityBadge count={newCount} className="-right-2 -top-1.5" />
                    {active && <ActiveDot />}
                  </span>
                  <span aria-hidden="true" className={`${LABEL} ${active ? "font-medium" : ""}`}>
                    {tab.label}
                  </span>
                </button>
              </li>
            );
          }
          return (
            <li key={tab.href} className={tab.laptopOnly ? "hidden md:block" : "flex-1 md:flex-none"}>
              <Link
                href={tab.href}
                data-tour={`tab-${tab.label.toLowerCase()}`}
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                onClick={scrollToTopIfHere(pathname, tab.href)}
                className={`${ROW} ${color}`}
              >
                <span className="relative">
                  <Icon>{tab.icon}</Icon>
                  {active && <ActiveDot />}
                </span>
                {/* Laptop only: fades in as the sidebar widens. */}
                <span aria-hidden="true" className={`${LABEL} ${active ? "font-medium" : ""}`}>
                  {tab.label}
                </span>
              </Link>
            </li>
          );
        })}
        <DesktopLogMeal pathname={pathname} />
      </ul>

      {/* Laptop only: the logo in the top corner, linking home, like Instagram.
          Collapsed sidebar: centered in the first 72px, so it doesn't move as
          the sidebar widens. Always-open sidebar: left edge in line with the icons. */}
      <Link
        href="/feed"
        aria-label="Slopkins home"
        onClick={scrollToTopIfHere(pathname, "/feed")}
        className="pointer-events-auto absolute left-0 top-6 hidden w-[72px] justify-center transition-opacity hover:opacity-80 md:flex lg:left-6 lg:w-auto"
      >
        <Logo className="h-10" />
      </Link>

      {/* Laptop only: tutorial and settings, at the bottom like Instagram's "More". */}
      <div className="pointer-events-auto absolute inset-x-3 bottom-6 hidden flex-col gap-1 md:flex">
        <button type="button" onClick={startTour} aria-label="How Slopkins works" className={`${ROW} cursor-pointer text-gray-500 hover:text-gray-700`}>
          <Icon>
            {/* Question mark in a circle. */}
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
            <path d="M12 17h.01" />
          </Icon>
          <span aria-hidden="true" className={LABEL}>
            Tutorial
          </span>
        </button>
        {/* Opens above itself; fixed so the narrow sidebar doesn't clip it. */}
        <SettingsMenu
          buttonClassName={`${ROW} cursor-pointer text-gray-600 hover:text-gray-900`}
          menuClassName="fixed bottom-[132px] left-3"
        >
          <MenuIcon className="h-6 w-6" />
          <span aria-hidden="true" className={LABEL}>
            More
          </span>
        </SettingsMenu>
      </div>
    </nav>
    {panelOpen && <NotificationsPanel onClose={() => setPanelOpenOn(null)} />}
    </>
  );
}
