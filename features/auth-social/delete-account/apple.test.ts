import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { appleClientSecret, appleConfig, revokeApple } from "./apple";
import { signedInRecently } from "./recent";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const env = {
  APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KEY", APPLE_PRIVATE_KEY: pem.replaceAll("\n", "\\n"),
  APPLE_BUNDLE_ID: "app.slopkins", APPLE_SERVICES_ID: "app.slopkins.web",
} as unknown as NodeJS.ProcessEnv;
const config = appleConfig("app", env)!;

/** Stands in for Apple: answers in order and remembers what it was sent. */
function apple(...answers: [number, object?][]) {
  const sent: { path: string; fields: Record<string, string> }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    sent.push({ path: new URL(url).pathname, fields: Object.fromEntries(init.body as URLSearchParams) });
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body ?? {}), { status });
  }) as unknown as typeof fetch;
  return { sent, request };
}

test("the client secret is signed the way Apple checks it", () => {
  const now = Date.UTC(2027, 3, 12);
  const [header, payload, signature] = appleClientSecret(config, now).split(".");
  const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  assert.deepEqual(read(header), { alg: "ES256", kid: "KEY" });
  assert.deepEqual(read(payload), {
    iss: "TEAM", iat: now / 1000, exp: now / 1000 + 300, aud: "https://appleid.apple.com", sub: "app.slopkins",
  });
  assert.ok(verify("sha256", Buffer.from(`${header}.${payload}`),
    { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
});

test("the app's code is exchanged, then the token is revoked", async () => {
  const { sent, request } = apple([200, { refresh_token: "r1", access_token: "a1" }], [200]);
  await revokeApple(config, { code: "c1" }, request);
  assert.deepEqual(sent.map((s) => s.path), ["/auth/token", "/auth/revoke"]);
  assert.equal(sent[0].fields.code, "c1");
  assert.equal(sent[0].fields.client_id, "app.slopkins");
  assert.deepEqual([sent[1].fields.token, sent[1].fields.token_type_hint], ["r1", "refresh_token"]);
});

test("the website's token is revoked directly, for the website's id", async () => {
  const { sent, request } = apple([200]);
  await revokeApple(appleConfig("web", env)!, { token: "r2", kind: "refresh_token" }, request);
  assert.deepEqual(sent.map((s) => s.path), ["/auth/revoke"]);
  assert.equal(sent[0].fields.client_id, "app.slopkins.web");
});

test("a refusal throws without repeating the code", async () => {
  await assert.rejects(revokeApple(config, { code: "secret-code" }, apple([400]).request), (error: Error) =>
    /400/.test(error.message) && !error.message.includes("secret-code"));
  assert.equal(appleConfig("app", {} as NodeJS.ProcessEnv), null);
});

test("signedInRecently reads the sign-in, not a refresh", () => {
  const now = Date.now();
  const at = (minutes: number, method = "oauth") => ({ method, timestamp: Math.floor(now / 1000) - minutes * 60 });
  assert.equal(signedInRecently({ amr: [at(1)] }, now), true);
  assert.equal(signedInRecently({ amr: [at(11)] }, now), false);
  assert.equal(signedInRecently({ amr: [at(300), at(2)] }, now), true);
  assert.equal(signedInRecently({ amr: [at(300), at(0, "token_refresh")] }, now), false);
  assert.equal(signedInRecently({ amr: [at(-60)] }, now), false);
  for (const claims of [null, {}, { amr: [] }, { amr: "x" }, { amr: [null, "oauth", { method: "oauth" }] }]) {
    assert.equal(signedInRecently(claims, now), false);
  }
});

test("signedInRecently counts only someone proving who they are", () => {
  const now = Date.now();
  const at = (method: string) => ({ method, timestamp: Math.floor(now / 1000) - 60 });
  // Following an emailed link to change an address, accept an invite or reset
  // a password isn't signing in again; nor is a third-party app's grant.
  for (const method of ["email_change", "invite", "recovery", "anonymous", "oauth_provider/authorization_code", "token_refresh", "something_new"]) {
    assert.equal(signedInRecently({ amr: [at(method)] }, now), false, method);
  }
  for (const method of ["oauth", "password", "otp", "magiclink", "sso/saml", "web3", "totp", "mfa/totp", "mfa/phone", "mfa/webauthn"]) {
    assert.equal(signedInRecently({ amr: [at(method)] }, now), true, method);
  }
});
