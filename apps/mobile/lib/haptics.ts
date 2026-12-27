import * as Haptics from "expo-haptics";

const ignore = () => {};
/** A small tick, for picking something. */
export const tick = () => void Haptics.selectionAsync().catch(ignore);
/** A light tap, for likes and saves. */
export const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(ignore);
export const success = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(ignore);
export const failure = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(ignore);
