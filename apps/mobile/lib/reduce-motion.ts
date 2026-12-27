import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let reduced = false;
const listeners = new Set<() => void>();
function set(value: boolean) {
  reduced = value;
  listeners.forEach((listener) => listener());
}
AccessibilityInfo.isReduceMotionEnabled().then(set, () => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", set);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Whether the phone's Reduce Motion setting is on. */
export const useReduceMotion = () => useSyncExternalStore(subscribe, () => reduced);
