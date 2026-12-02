// Lets the menu cancel a running scan when it opens the cart, so the cart's
// meal-photo camera never opens while the model is in memory. Tiny and
// separate from scan-plate.tsx, which the menu only loads on demand.
let cancelActive: (() => void) | null = null;

/** Registers the mounted scanner's cancel; returns a function that unregisters it. */
export function registerActiveScan(cancel: () => void) {
  cancelActive = cancel;
  return () => {
    if (cancelActive === cancel) cancelActive = null;
  };
}

/** Stops a scan that's downloading or processing. Does nothing otherwise. */
export function cancelActiveScan() {
  cancelActive?.();
}
