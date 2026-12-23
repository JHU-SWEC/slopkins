// What /api/v1 sends and accepts. Released apps depend on these shapes, so
// only add optional fields; anything else needs /api/v2 (docs/ios-app-plan.md,
// "Living with old app versions").
import type { FavoriteOnMenuItem } from "../activity/types";
import type { HallSlug } from "../halls";
import type { DishDetails, MenuTab } from "../menu-types";

/** Each code's HTTP status. The app switches on the code and shows the message. */
export const API_ERRORS = {
  bad_request: 400,
  unauthorized: 401,
  /** The delete route wants a sign-in from the last few minutes. */
  sign_in_again: 403,
  not_found: 404,
  not_on_menu: 404,
  /** The plates above and below aren't neighbors anymore: reload the list and compare again. */
  list_changed: 409,
  /** This draft was saved before, and the post has since been deleted: drop the draft. */
  already_saved: 409,
  blocked_text: 422,
  too_many: 429,
  failed: 500,
  menu_unavailable: 502,
  not_set_up: 503,
} as const;

export type ApiErrorCode = keyof typeof API_ERRORS;
export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

/** GET /api/v1/config */
export type ApiConfig = {
  /** Older app versions show `message` and nothing else. */
  minimumVersion: string;
  message: string;
};

/** GET /api/v1/halls */
export type ApiHalls = { halls: ApiHall[] };
export type ApiHall = {
  slug: HallSlug;
  name: string;
  open: boolean;
  /** e.g. "Serving dinner", "Opens at 11 am", "Closed" */
  status: string;
  /** The best-rated dish now or next, e.g. { label: "Top-rated at lunch", … } */
  top: { label: string; name: string; score: number; plates: number } | null;
};

/** GET /api/v1/halls/[slug]/menus?date=. Nutrition is null unless you're signed in, as on the website. */
export type ApiMenus = { hallSlug: HallSlug; date: string; today: string; canLog: boolean; tabs: MenuTab[] };

/** GET /api/v1/halls/[slug]/dishes/[foodId]?date= */
export type ApiDish = DishDetails;

/** GET /api/v1/activity/favorites */
export type ApiFavorites = {
  /** Mark favorites seen up to this moment, but only when status is "complete". */
  asOf: string;
  serviceDate: string;
  /** "partial": a hall's menu couldn't be read. */
  status: "complete" | "partial" | "unavailable";
  items: FavoriteOnMenuItem[];
};
