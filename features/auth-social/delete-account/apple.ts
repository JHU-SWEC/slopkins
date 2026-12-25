// Tells Apple to forget someone who is deleting their account, as Apple
// requires of apps with Sign in with Apple. Server only. No imports from Next
// so it can be tested with plain Node.
import { createPrivateKey, sign } from "node:crypto";

export type AppleConfig = {
  teamId: string;
  /** The id of the Sign in with Apple key, and the key itself (the .p8 file's text). */
  keyId: string;
  privateKey: string;
  /** What the login was made for: the app's bundle id, or the website's Services ID. */
  clientId: string;
};

/** What we hold from Apple: a one-time code (the app), or a token Supabase got for it (the website). */
export type AppleGrant = { code: string } | { token: string; kind: "refresh_token" | "access_token" };

const APPLE = "https://appleid.apple.com";

/** The settings, or null where Sign in with Apple isn't set up. */
export function appleConfig(client: "app" | "web", env = process.env): AppleConfig | null {
  const clientId = client === "app" ? env.APPLE_BUNDLE_ID : env.APPLE_SERVICES_ID;
  if (!env.APPLE_TEAM_ID || !env.APPLE_KEY_ID || !env.APPLE_PRIVATE_KEY || !clientId) return null;
  return {
    teamId: env.APPLE_TEAM_ID,
    keyId: env.APPLE_KEY_ID,
    // Env settings often hold the line breaks as "\n".
    privateKey: env.APPLE_PRIVATE_KEY.replaceAll("\\n", "\n"),
    clientId,
  };
}

/** The short-lived token that proves a request comes from us. */
export function appleClientSecret(config: AppleConfig, now = Date.now()) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const issued = Math.floor(now / 1000);
  const body = `${part({ alg: "ES256", kid: config.keyId })}.${part({
    iss: config.teamId, iat: issued, exp: issued + 300, aud: APPLE, sub: config.clientId,
  })}`;
  const signature = sign("sha256", Buffer.from(body), { key: createPrivateKey(config.privateKey), dsaEncoding: "ieee-p1363" });
  return `${body}.${signature.toString("base64url")}`;
}

/** Throws if Apple refuses. The error never includes the code or a token. */
export async function revokeApple(config: AppleConfig, grant: AppleGrant, request: typeof fetch = fetch) {
  const post = async (path: string, fields: Record<string, string>) => {
    const response = await request(`${APPLE}${path}`, {
      method: "POST",
      body: new URLSearchParams({ client_id: config.clientId, client_secret: appleClientSecret(config), ...fields }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Apple answered ${response.status} to ${path}`);
    return response;
  };

  let held = grant;
  if ("code" in held) {
    const response = await post("/auth/token", { grant_type: "authorization_code", code: held.code });
    const tokens = (await response.json()) as { refresh_token?: string; access_token?: string };
    if (tokens.refresh_token) held = { token: tokens.refresh_token, kind: "refresh_token" };
    else if (tokens.access_token) held = { token: tokens.access_token, kind: "access_token" };
    else throw new Error("Apple sent no token for the code");
  }
  await post("/auth/revoke", { token: held.token, token_type_hint: held.kind });
}
