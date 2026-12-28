// What /api/v1 sends and accepts. Released apps depend on these shapes, so
// only add optional fields; anything else needs /api/v2 (docs/ios-app-plan.md,
// "Living with old app versions").
import type { FavoriteOnMenuItem } from "../activity/types";
import type { HallSlug } from "../halls";
import type { DishDetails, MenuTab } from "../menu-types";
import type { RankedPlate, Sentiment } from "../ranking/types";
import type { ReportReason, ReportTarget } from "../safety/reasons";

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
  /** The request body is over the route's limit. */
  too_large: 413,
  blocked_text: 422,
  too_many: 429,
  failed: 500,
  menu_unavailable: 502,
  not_set_up: 503,
  /** Supabase Auth couldn't be reached to check the login. Not signed out: try again. */
  auth_unavailable: 503,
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

/** POST /api/v1/meals */
export type ApiSaveMeal = {
  /** A UUID made once per draft. Send the same one when retrying. */
  clientId: string;
  hallSlug: HallSlug;
  menuTypeSlug: string;
  /** The menu's day, YYYY-MM-DD. */
  serviceDate: string;
  foodIds: number[];
  /** The station each dish was picked from, by food id. */
  dishSources?: Record<number, { tab: string; station: string } | null>;
  /** Already uploaded to the meal-photos bucket. */
  photoPath?: string | null;
  caption?: string | null;
  customTitle?: string | null;
  /** Profile ids. */
  tagged?: string[];
  sentiment: Sentiment;
  /** The plates (meal ids) the comparisons ended between; null at either end of the group. */
  above: number | null;
  below: number | null;
};
export type ApiSavedMeal = { mealId: number; list: RankedPlate[] };

/** POST /api/v1/saved-dishes */
export type ApiSaveDish = {
  list: "want-to-try" | "favorites";
  hallSlug: HallSlug;
  menuTypeSlug: string;
  /** The menu's day; anything outside the browsable weeks means today. */
  date?: string;
  foodId: number;
};
/** dishId is what to delete from dish_alerts or dish_favorites to undo it. */
export type ApiSavedDish = { dishId: number };

/** POST /api/v1/reports. Answers { ok: true }. */
export type ApiReport = { target: ReportTarget; reason: ReportReason; details?: string };

/** POST /api/v1/raw-meat-reports, for a dish on today's menu. Answers { ok: true }. */
export type ApiRawMeatReport = { hallSlug: HallSlug; menuTypeSlug: string; foodId: number };

/** DELETE /api/v1/account, within 10 minutes of signing in. Answers { ok: true }. */
export type ApiDeleteAccount = {
  /** The authorization code from the Sign in with Apple that just happened. */
  appleCode?: string;
};
