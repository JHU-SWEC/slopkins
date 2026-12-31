/**
 * A server address from the build's settings, checked: just scheme, host and
 * port, since paths are added to it ("https://x.example?a" + "/api/v1" would
 * reach the wrong page). Plain http only in development: a build for testers
 * or the App Store would send logins unencrypted.
 */
export function checkAddress(name: string, value: string | undefined, { dev }: { dev: boolean }): string {
  if (!value) throw new Error(`${name} isn't set. See "iPhone app" in the README.`);
  const address = value.trim().replace(/\/$/, "");
  const match = /^(https?):\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.exec(address);
  if (!match) throw new Error(`${name} must be just an address like https://example.com, not "${value}". See "iPhone app" in the README.`);
  if (match[1].toLowerCase() === "http" && !dev) throw new Error(`${name} must start with https:// outside development builds.`);
  return address;
}
