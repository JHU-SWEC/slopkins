import { useEffect, useRef, type RefObject } from "react";
import { useMealLogGuide } from "../../meal-log-guide";

// What moves when a Log Meal session starts on a hall's menu: "Scan your
// plate" opens up beside the search box, then the dishes' round marks flash.

/** Runs `run` once the scan button has finished opening; returns a cancel. */
function afterScanReveal(reveal: HTMLDivElement | null, run: () => void) {
  let canceled = false;
  const animations = reveal?.getAnimations() ?? [];
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (!canceled) run();
  });
  return () => { canceled = true; };
}

/** "Scan your plate": widens into place, then ripples once the first time it's on screen. */
export function ScanGuideButton({ onScan, disabled, revealRef }: {
  onScan: () => void;
  disabled: boolean;
  revealRef: RefObject<HTMLDivElement | null>;
}) {
  const { scanPulsePendingRef: pulsePending } = useMealLogGuide();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rippleRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const wrapper = revealRef.current;
    const button = buttonRef.current;
    if (!wrapper || !button) return;

    const width = button.getBoundingClientRect().width;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      wrapper.style.width = `${width}px`;
      wrapper.style.opacity = "1";
      return;
    }

    const duration = 760;
    const easing = "cubic-bezier(0.12, 0.9, 0.22, 1)";
    const expansion = wrapper.animate(
      [
        { width: "0px", opacity: 0 },
        { width: `${width}px`, opacity: 1 },
      ],
      { duration, easing, fill: "forwards" },
    );
    const buttonExpansion = button.animate(
      [
        { width: "0px", paddingLeft: "0px", paddingRight: "0px" },
        { width: `${width}px`, paddingLeft: "16px", paddingRight: "16px" },
      ],
      { duration, easing },
    );
    return () => {
      expansion.cancel();
      buttonExpansion.cancel();
    };
  }, [revealRef]);

  useEffect(() => {
    const button = buttonRef.current;
    const ripples = rippleRef.current?.children;
    if (!button || !ripples || !pulsePending.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animations: Animation[] = [];
    let frame: number | undefined;
    const play = () => {
      if (!pulsePending.current) return;
      pulsePending.current = false;
      for (const [index, ripple] of Array.from(ripples).entries()) {
        const strength = index === 0 ? 30 : 22;
        const color = `color-mix(in srgb, var(--color-slopkins-blue) ${strength}%, transparent)`;
        animations.push(ripple.animate(
          [
            { boxShadow: `0 0 0 0 ${color}`, opacity: 1 },
            { boxShadow: `0 0 0 32px ${color}`, opacity: 0, offset: 0.75 },
            { boxShadow: `0 0 0 32px ${color}`, opacity: 0 },
          ],
          { delay: index * 650, duration: 2400, easing: "ease-out" },
        ));
      }
    };

    // Wait for the expanded button to be on screen before consuming the cue.
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      if (!entry || entry.intersectionRatio < 0.75) return;
      observer?.disconnect();
      play();
    }, { threshold: 0.75 });
    const stopWaiting = afterScanReveal(revealRef.current, () => {
      if (observer) observer.observe(button);
      else frame = requestAnimationFrame(play);
    });
    return () => {
      stopWaiting();
      observer?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      animations.forEach((animation) => animation.cancel());
    };
  }, [pulsePending, revealRef]);

  return (
    <>
      {/* Keep the rings outside the button's clipped reveal content. */}
      <span ref={rippleRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute inset-0 rounded-full opacity-0" />
        <span className="absolute inset-0 rounded-full opacity-0" />
      </span>
      <button
        ref={buttonRef}
        type="button"
        onClick={onScan}
        disabled={disabled}
        className="absolute right-0 top-0 flex min-h-11 w-max shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-full bg-slopkins-blue px-4 text-sm font-medium text-on-slopkins-blue transition hover:opacity-85 focus-visible:outline-none focus-visible:brightness-90 motion-safe:active:scale-95"
      >
        <CameraIcon className="size-5" />
        Scan your plate
      </button>
    </>
  );
}

/**
 * Flashes the marks beside the dishes three times when you start picking, once
 * some are on screen above the plate bar.
 */
export function useCheckboxFlash(
  menuRef: RefObject<HTMLDivElement | null>,
  scanRevealRef: RefObject<HTMLDivElement | null>,
  picking: boolean,
) {
  const { checkboxFlashPendingRef } = useMealLogGuide();
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu || !picking || !checkboxFlashPendingRef.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame: number | undefined;
    let visibility: IntersectionObserver | undefined;
    let rows: MutationObserver | undefined;
    const flash = () => {
      if (!checkboxFlashPendingRef.current) return;
      checkboxFlashPendingRef.current = false;
      visibility?.disconnect();
      rows?.disconnect();
      const start = performance.now();
      const flashDuration = 650;
      const draw = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= 3 * flashDuration) {
          menu.style.removeProperty("--meal-guide-checkbox-opacity");
          return;
        }
        const progress = (elapsed % flashDuration) / flashDuration;
        const opacity = (1 - Math.cos(2 * Math.PI * progress)) / 2;
        menu.style.setProperty("--meal-guide-checkbox-opacity", String(opacity));
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    const stopWaiting = afterScanReveal(scanRevealRef.current, () => {
      if (typeof IntersectionObserver === "undefined") {
        flash();
        return;
      }
      const plateBar = menu.querySelector('[data-tour="review-meal"]')?.getBoundingClientRect();
      const bottom = plateBar?.height ? Math.max(0, window.innerHeight - plateBar.top) : 0;
      visibility = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= 0.5)) flash();
      }, { rootMargin: `0px 0px -${bottom}px 0px`, threshold: 0.5 });
      const observeCheckboxes = () => {
        visibility?.disconnect();
        for (const checkbox of menu.querySelectorAll("[data-meal-guide-checkbox]")) {
          visibility?.observe(checkbox);
        }
      };
      rows = new MutationObserver(observeCheckboxes);
      rows.observe(menu, { childList: true, subtree: true });
      observeCheckboxes();
    });
    return () => {
      stopWaiting();
      visibility?.disconnect();
      rows?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      menu.style.removeProperty("--meal-guide-checkbox-opacity");
    };
  }, [checkboxFlashPendingRef, menuRef, picking, scanRevealRef]);
}

function CameraIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
