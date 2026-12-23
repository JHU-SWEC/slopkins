"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

const LogGuideContext = createContext<{
  active: boolean;
  setActive: (active: boolean) => void;
  scanPulsePendingRef: RefObject<boolean>;
  checkboxFlashPendingRef: RefObject<boolean>;
} | null>(null);

export function MealLogGuideProvider({ children }: { children: ReactNode }) {
  const [active, setGuideActive] = useState(false);
  const scanPulsePendingRef = useRef(false);
  const checkboxFlashPendingRef = useRef(false);

  function setActive(next: boolean) {
    scanPulsePendingRef.current = next;
    checkboxFlashPendingRef.current = next;
    setGuideActive(next);
  }

  return (
    <LogGuideContext.Provider value={{ active, setActive, scanPulsePendingRef, checkboxFlashPendingRef }}>
      {children}
    </LogGuideContext.Provider>
  );
}

export function useMealLogGuide() {
  const guide = useContext(LogGuideContext);
  if (!guide) throw new Error("MealLogGuideProvider is required.");
  return guide;
}

const plusStyle = "fixed right-8 bottom-24 z-30 grid size-14 place-items-center rounded-full bg-[#fff] text-slopkins-blue shadow-md transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slopkins-blue motion-safe:active:scale-95 md:hidden dark:bg-slopkins-blue dark:text-on-slopkins-blue";

export function useEntryPulse() {
  const [pulsing, setPulsing] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setPulsing(false), 3050);
    return () => window.clearTimeout(timer);
  }, []);
  return { pulsing, stopPulse: () => setPulsing(false) };
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function StartMealLogButton({ pulsing, stopPulse }: ReturnType<typeof useEntryPulse>) {
  const { setActive } = useMealLogGuide();
  return (
    <button type="button" className={`${plusStyle} ${pulsing ? "meal-log-ripple" : ""}`} aria-label="Log a meal" onClick={() => {
      stopPulse();
      setActive(true);
    }}>
      <PlusIcon />
    </button>
  );
}

export function CloseMealLogGuide({ stopPulse }: { stopPulse?: () => void }) {
  const { setActive } = useMealLogGuide();
  return (
    <button type="button" aria-label="Dismiss meal logging instructions" onClick={() => {
      stopPulse?.();
      setActive(false);
    }}
      className="grid size-11 shrink-0 place-items-center rounded-full text-xl text-gray-500 transition hover:bg-gray-100 hover:text-foreground">
      <span aria-hidden="true">×</span>
    </button>
  );
}

export function MealLogEntry() {
  const pathname = usePathname();
  const [openedOnHome] = useState(pathname === "/feed");
  const { active, setActive, scanPulsePendingRef, checkboxFlashPendingRef } = useMealLogGuide();
  const previousPathname = useRef(pathname);
  const { pulsing, stopPulse } = useEntryPulse();

  // Cache Components keeps recently visited menus mounted with their effects
  // paused. Re-arm the cues when leaving a hall menu so returning to that
  // cached route plays them again. Meal tabs do not change the pathname.
  useLayoutEffect(() => {
    const previous = previousPathname.current;
    if (active && previous.startsWith("/dining/") && previous !== pathname) {
      scanPulsePendingRef.current = true;
      checkboxFlashPendingRef.current = true;
    }
    previousPathname.current = pathname;
  }, [active, scanPulsePendingRef, checkboxFlashPendingRef, pathname]);

  if (pathname === "/feed") {
    return (
      <Link href="/dining" data-tour="log-meal" className={`${plusStyle} ${openedOnHome && pulsing ? "meal-log-ripple" : ""}`} aria-label="Log a meal" onNavigate={() => {
        stopPulse();
        setActive(true);
      }}>
        <PlusIcon />
      </Link>
    );
  }
  return pathname === "/dining" ? <DiningLogEntry /> : null;
}

function DiningLogEntry() {
  const { active } = useMealLogGuide();
  const pulse = useEntryPulse();
  if (!active) return <StartMealLogButton {...pulse} />;
  return (
    <div data-meal-guide="hall" className="fixed inset-x-0 bottom-16 z-30 border-t border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))] px-4 py-3 md:bottom-0 md:left-[72px] lg:left-52 xl:hidden">
      <div className="mx-auto flex max-w-[37.5rem] items-center gap-3">
        <HallMealLogInstructions stopPulse={pulse.stopPulse} />
      </div>
    </div>
  );
}

export function HallMealLogInstructions({ stopPulse }: { stopPulse?: () => void }) {
  return (
    <>
      <div className="min-w-0 flex-1" role="status">
        <p className="font-serif text-lg font-bold leading-tight">Where did you eat?</p>
        <p className="mt-1 text-sm">Choose a dining hall on the map or in the list.</p>
      </div>
      <CloseMealLogGuide stopPulse={stopPulse} />
    </>
  );
}
