import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { asUser, privateJson } from "../api";

// Read when a client is made, so set before any test runs.
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
/** Supabase Auth answers every request with this, or can't be reached at all (null). */
function auth(status: number | null) {
  globalThis.fetch = (async () => {
    if (status === null) throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ msg: "nope" }), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const claims = { sub: "a0000000-0000-4000-8000-00000000000a", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 };
/** Signed with a key Supabase has to be asked about: ES256 with an unknown key id, or the legacy HS256 secret. */
const token = (alg: "ES256" | "HS256") => `${part({ alg, typ: "JWT", kid: `kid-${Math.random()}` })}.${part(claims)}.c2ln`;
const call = (bearer?: string) =>
  asUser(new Request("http://localhost/api/v1/activity/favorites", { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }),
    async () => privateJson({ ok: true }));

test("Supabase Auth being down is 503, not signed out", async () => {
  for (const status of [null, 500, 503]) {
    for (const alg of ["ES256", "HS256"] as const) {
      auth(status);
      const response = await call(token(alg));
      assert.equal(response.status, 503, `${alg}, auth answering ${status}`);
      assert.equal((await response.json()).error.code, "auth_unavailable");
    }
  }
});

test("a bad login is still 401", async () => {
  auth(401);
  for (const bearer of [undefined, "junk", "a.b.c", token("HS256")]) {
    assert.equal((await call(bearer)).status, 401, String(bearer));
  }
  auth(null);
  const expired = `${part({ alg: "ES256", kid: "k" })}.${part({ ...claims, exp: 1 })}.c2ln`;
  assert.equal((await call(expired)).status, 401, "expired: no need to ask");
});
