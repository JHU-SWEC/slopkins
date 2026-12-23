// Every link that opens the app passes through here first. A login may only
// finish in the sign-in window that started it (lib/sign-in.ts), so a link
// that looks like one is ignored: following it could sign someone in as
// somebody else.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (/(^|\/)auth\/callback(?=$|[/?#])/i.test(path)) return initial ? "/" : null;
  return path;
}
