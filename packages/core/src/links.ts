// Which of the website's links the iPhone app can open, checked piece by
// piece: a link can come from anyone.
import { getHall } from "./halls";
import { validReferralCode } from "./invites/code";
import { isBigintId } from "./page-cursor";

const USERNAME = /^[a-z0-9_]{3,20}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The app screen for a path like "/post/12?comment=34", written out again from
 * the parts that were checked. Null for anything the app has no screen for,
 * which belongs in the browser.
 */
export function appPath(path: string): string | null {
  const [address, query = ""] = path.split("#")[0].split("?");
  const parts = address.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  const [area, id = "", rest] = parts;

  if (area === "post" && parts.length === 2 && isBigintId(id)) {
    const comment = params.get("comment") ?? "";
    return `/post/${id}${isBigintId(comment) ? `?comment=${comment}` : ""}`;
  }
  if (area === "u" && USERNAME.test(id.toLowerCase())) {
    const person = `/u/${id.toLowerCase()}`;
    if (parts.length === 2) return person;
    if (parts.length === 3 && (rest === "followers" || rest === "following")) return `${person}/${rest}`;
  }
  if (area === "dining" && parts.length === 1) return "/dining";
  if (area === "dining" && parts.length === 2 && getHall(id)) {
    const date = params.get("date") ?? "";
    return `/dining/${id}${DAY.test(date) ? `?date=${date}` : ""}`;
  }
  if (area === "auth" && id === "invite" && parts.length === 3 && validReferralCode(rest)) return `/auth/invite/${rest.toLowerCase()}`;
  return null;
}
