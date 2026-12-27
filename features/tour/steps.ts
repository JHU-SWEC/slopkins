import { halls } from "@slopkins/core/halls";

// One stop on the guided tour. The tour goes to `route` (if set), then
// highlights the element with data-tour={target}. Without a target, or if the
// target never shows up (slow menu, empty list), the card sits in the middle.
export type TourStep = {
  route?: string;
  target?: string;
  title: string;
  body: string;
};

// Kept short on purpose: a long tour gets skipped.
const COMMON_STEPS: TourStep[] = [
  {
    route: "/feed",
    target: "tabs",
    title: "Welcome to Slopkins",
    body: "Rank the food at JHU's dining halls and see what your friends are eating. The house is your Feed, the magnifying glass finds people, the fork and knife is Menus (today's menus, where you log a meal), and the person is you. The bell shows your notifications.",
  },
  {
    route: "/feed",
    target: "log-meal",
    title: "Start logging a meal",
    body: "Tap + to start. Choose your dining hall, then pick dishes from the menu or scan your plate.",
  },
  {
    // Ranking happens here, right after logging, so it's explained here too.
    route: `/dining/${halls[0].slug}`,
    target: "menu-list",
    title: "Log and rank what you ate",
    body: "The best-rated dishes are at the top. Choose what you had or scan your plate, then tap Rate to score your meal and compare plates.",
  },
];

// Hearts only show for signed-in people, so this step is signed-in only.
const FAVORITE_STEP: TourStep = {
  route: `/dining/${halls[0].slug}`,
  target: "favorite-dish",
  title: "Favorite your go-tos",
  body: "Tap ••• next to a dish to favorite it or save it to try. When a favorite is on a hall's menu, you'll get a notification under the bell that day.",
};

// Laptops: a Tutorial row in the sidebar. Phones: Tutorial in the ☰ menu.
const REPLAY = "Tap Tutorial (in the ☰ menu on phones) to see this tour again.";

// /profile sends signed-out people to /login, outside the app, so they get a
// pointer to the Profile tab instead of a visit.
const SIGNED_IN_STEPS: TourStep[] = [
  {
    route: "/profile",
    target: "profile-tabs",
    title: "Your lists",
    body: "Your profile keeps everything you rank. Activity shows every meal you've logged, Rankings lists your plates best first, and Want to Try holds dishes and plates you've bookmarked.",
  },
  {
    route: "/profile",
    target: "profile-actions",
    title: "Make it yours",
    body: `Edit profile changes your photo, name, and bio. Share sends a link to your profile. ${REPLAY}`,
  },
];

const SIGNED_OUT_STEPS: TourStep[] = [
  {
    target: "tab-profile",
    title: "Your profile",
    body: `Log in to save your meals and favorite dishes (you'll be notified when they're on the menu). Then tap the person icon to see your ranked list and edit your profile. ${REPLAY}`,
  },
];

export function tourSteps(signedIn: boolean): TourStep[] {
  return signedIn ? [...COMMON_STEPS, FAVORITE_STEP, ...SIGNED_IN_STEPS] : [...COMMON_STEPS, ...SIGNED_OUT_STEPS];
}
