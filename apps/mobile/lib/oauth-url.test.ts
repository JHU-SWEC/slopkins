import assert from "node:assert/strict";
import { test } from "node:test";
import { codeFromCallback, usesSha256 } from "./oauth-url";

const CALLBACK = "slopkins://auth/callback";

test("takes the code only from our own callback", () => {
  assert.equal(codeFromCallback(`${CALLBACK}?code=abc`, CALLBACK), "abc");
  assert.equal(codeFromCallback(`${CALLBACK}?code=abc#`, CALLBACK), "abc");
  assert.equal(codeFromCallback(`${CALLBACK}?error=access_denied&code=abc`, CALLBACK), null);
  assert.equal(codeFromCallback(CALLBACK, CALLBACK), null);
  assert.equal(codeFromCallback("slopkins://auth/callback/x?code=abc", CALLBACK), null);
  // The implicit flow would put the login itself in the link: never accepted.
  assert.equal(codeFromCallback(`${CALLBACK}#access_token=t&refresh_token=r`, CALLBACK), null);
});

test("usesSha256", () => {
  assert.equal(usesSha256("https://x.test/authorize?code_challenge=a&code_challenge_method=s256"), true);
  assert.equal(usesSha256("https://x.test/authorize?code_challenge=a&code_challenge_method=plain"), false);
  assert.equal(usesSha256("https://x.test/authorize"), false);
});
