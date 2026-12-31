// What to tell the user when a step of a scan fails (scan-plate.tsx).

export const STEPS = {
  photo: "Reading the photo",
  dishes: "Loading this menu's dishes",
  model: "Loading the scanner",
  analyze: "Analyzing the photo",
} as const;

/** The user-facing message for a failed step. `online` is navigator.onLine. */
export function explain(label: string, raw: string, online = true) {
  // Only the steps that use the network can fail for being offline; decoding
  // and analyzing the photo happen on the device.
  if (!online && (label === STEPS.dishes || label === STEPS.model)) return "You're offline. Connect to the internet and try again.";
  if (/out of memory|Aborted\(|RangeError|allocation/i.test(raw)) {
    return "Your phone ran out of memory while scanning. Close other tabs and apps, then try again.";
  }
  if (/quota/i.test(raw)) return "Your phone doesn't have enough free storage to save the scanner. Free up some space and try again.";
  if (label === STEPS.photo) return "Couldn't open that photo. Try another photo, or a JPEG or PNG.";
  if (label === STEPS.dishes) return "Couldn't load this menu's dish data. Check your connection and try again.";
  if (label === STEPS.model) return "Couldn't load the scanner. Check your connection (it's a big download the first time) and try again.";
  return "Couldn't scan that photo. Try again or pick your dishes from the menu.";
}
