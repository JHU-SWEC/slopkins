import { appPath } from "@slopkins/core/links";

type Where = { screen: string } | { browser: string } | "ignore" | "start";

/**
 * What to do with a link that opened the app: one of our web links, one with
 * the app's own scheme, or just a path. Links can come from anyone, so nothing
 * passes through unchecked.
 */
export function whereTo(link: string, site: string, { dev = false } = {}): Where {
  // A development build's own link to the computer it loads from. Only that
  // exact form, and only there: anywhere else it would let any path through.
  if (dev && /^[a-z][a-z0-9+.-]*:\/\/expo-development-client\/?(?=$|\?)/i.test(link)) return { screen: link };
  const web = /^https?:\/\/[^/?#]+/i.exec(link)?.[0];
  if (web) {
    const path = link.slice(web.length) || "/";
    if (web.toLowerCase() !== site.toLowerCase()) return "ignore";
    const screen = appPath(path);
    if (screen) return { screen };
    return /^\/(?=$|[?#])/.test(path) ? "start" : { browser: site + path };
  }
  const path = link.replace(/^[a-z][a-z0-9+.-]*:\/*/i, "/").replace(/^\/*/, "/");
  if (/^\/(?=$|[?#])/.test(path)) return "start";
  // A login may only finish in the sign-in window that started it
  // (sign-in.ts): following a link that looks like one could sign someone in
  // as somebody else. Any other app path has no business coming from outside.
  const screen = appPath(path);
  return screen ? { screen } : "ignore";
}
