"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ComponentProps } from "react";
import { logOut } from "@/features/auth-social/actions";
import { FeedbackDialog } from "@/features/feedback/feedback-dialog";
import { ProfileSkinToggle } from "@/features/auth-social/invites/profile-skin-toggle";
import { createClient } from "@/lib/supabase/client";
import { toggleTheme } from "@/app/theme-toggle";
import { PlateScanPrivacySettings } from "@/features/plate-scan/privacy-settings";
import { toggleRarityScores } from "@/features/ranking/rarity";
import { startTour } from "@/features/tour/Tour";

// Three lines (like Instagram's settings button).
export function MenuIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

// Signed in? The layout is shared by signed-out pages too, so ask the browser
// client (it reads the session cookie) and keep up with logins and logouts.
// Null until it knows.
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => setSignedIn(data.session !== null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(session !== null));
    return () => data.subscription.unsubscribe();
  }, []);
  return signedIn;
}

const ITEM =
  "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition hover:bg-gray-100";

/**
 * More: three lines that open a small menu with the tutorial (phones only: laptops have
 * it in the sidebar), dark mode, loot rarity scores, feedback and log out.
 * `children` is what's inside the button; `menuClassName` places the menu.
 */
export function SettingsMenu(props: ComponentProps<typeof SettingsMenuContent>) {
  return <Suspense><SettingsMenuContent {...props} /></Suspense>;
}

function SettingsMenuContent({
  className,
  buttonClassName,
  menuClassName,
  children,
}: {
  className?: string;
  buttonClassName: string;
  menuClassName: string;
  children: React.ReactNode;
}) {
  const [manuallyOpen, setManuallyOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const returningToSettings = useSearchParams().get("settings") === "1";
  const open = manuallyOpen || returningToSettings;
  const signedIn = useSignedIn();
  const root = useRef<HTMLDivElement>(null);

  function close() {
    setManuallyOpen(false);
    const url = new URL(window.location.href);
    if (url.searchParams.get("settings") === "1") {
      url.searchParams.delete("settings");
      window.history.replaceState(null, "", url);
    }
  }

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (root.current?.getClientRects().length && !root.current.contains(event.target as Node)) close();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && root.current?.getClientRects().length) close();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={className}>
      <button
        type="button"
        onClick={() => open ? close() : setManuallyOpen(true)}
        aria-label="More"
        aria-expanded={open}
        aria-haspopup="menu"
        className={buttonClassName}
      >
        {children}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="More"
          className={`z-50 w-52 rounded-2xl border border-gray-200 bg-white p-1.5 text-gray-900 shadow-xl dark:bg-gray-100 ${menuClassName}`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              startTour();
            }}
            className={`${ITEM} text-gray-700 md:hidden`}
          >
            Tutorial
          </button>
          {/* Stays open, so you can see the change and flip back. */}
          <button type="button" role="menuitem" onClick={toggleTheme} className={`${ITEM} text-gray-700`}>
            <span className="dark:hidden">Dark Mode</span>
            <span className="hidden dark:inline">Light Mode</span>
          </button>
          <button type="button" role="menuitem" onClick={toggleRarityScores} className={`${ITEM} text-gray-700`}>
            <span className="rarity:hidden">Loot Rarity Scores</span>
            <span className="hidden rarity:inline">Numeric Scores</span>
          </button>
          {signedIn && <PlateScanPrivacySettings itemClassName={ITEM} />}
          {signedIn && (
            <Link href="/invite?from=settings" role="menuitem" onClick={close} className={`${ITEM} text-gray-700`}>
              Invite friends
            </Link>
          )}
          {signedIn && <ProfileSkinToggle className={ITEM} />}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              setFeedbackOpen(true);
            }}
            className={`${ITEM} text-gray-700`}
          >
            Send feedback
          </button>
          {signedIn === false ? (
            <Link href="/login" role="menuitem" onClick={close} className={`${ITEM} text-gray-700`}>
              Log In
            </Link>
          ) : (
            <form action={logOut}>
              <button type="submit" role="menuitem" className={`${ITEM} text-red-600 hover:text-red-700`}>
                Log Out
              </button>
            </form>
          )}
        </div>
      )}
      {feedbackOpen && <FeedbackDialog onClose={() => setFeedbackOpen(false)} />}
    </div>
  );
}
