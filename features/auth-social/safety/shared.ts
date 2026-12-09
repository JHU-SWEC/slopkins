// Safety tools shared by the server actions and the menus: what can be
// reported, and the reasons people pick from. Keep REPORT_REASONS in step with
// the check on content_reports.reason and report_content's list.

export const REPORT_REASONS = [
  { value: "spam", label: "Spam or ads" },
  { value: "harassment", label: "Bullying or harassment" },
  { value: "hate", label: "Hate speech or symbols" },
  { value: "sexual", label: "Nudity or sexual content" },
  { value: "violence", label: "Violence or threats" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export type ReportTarget =
  | { kind: "post"; id: number }
  | { kind: "comment"; id: number }
  | { kind: "profile"; id: string };

/** Same limit as content_reports.details. */
export const MAX_REPORT_DETAILS = 500;

export const BLOCKED_EVENT = "slopkins:user-blocked";

/** Tells lists already on screen (like the feed) to drop someone's posts right away. */
export function publishUserBlocked(userId: string) {
  window.dispatchEvent(new CustomEvent<string>(BLOCKED_EVENT, { detail: userId }));
}

export function reasonLabel(reason: string) {
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;
}
