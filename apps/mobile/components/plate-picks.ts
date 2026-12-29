/** The plate with a dish put on it, or taken off if it's already there. Decides from the plate it's given, not from what the screen last drew, so two quick taps can't put a dish on twice. */
export function toggled<T extends { id: number }>(dishes: T[], dish: T): T[] {
  return dishes.some((pick) => pick.id === dish.id) ? dishes.filter((pick) => pick.id !== dish.id) : [...dishes, dish];
}
