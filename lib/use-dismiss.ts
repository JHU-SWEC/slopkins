import { useEffect, useEffectEvent, type RefObject } from "react";

/**
 * For small popovers and menus: while `open`, a tap outside `box` or Escape
 * calls `close`. A box that isn't showing (the laptop menu on a phone) is left alone.
 */
export function useDismiss(open: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  const onDismiss = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    const showing = () => Boolean(box.current?.getClientRects().length);
    const outside = (event: PointerEvent) => {
      if (showing() && !box.current?.contains(event.target as Node)) onDismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && showing()) onDismiss();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, box]);
}
