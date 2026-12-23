import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteCodeFrom } from "../src/invites/code";

const CODE = "13ff51e0-21db-4c78-9ca8-81cc4de517a2";

test("finds the code in whatever was pasted", () => {
  for (const text of [CODE, `  ${CODE}\n`, `https://slopkins.example/auth/invite/${CODE}`, `Join me: https://x.test/auth/invite/${CODE.toUpperCase()}?a=1 see you`]) {
    assert.equal(inviteCodeFrom(text), CODE);
  }
  for (const text of ["", "hello", `${CODE}0`, `https://x.test/post/${CODE}`, `https://x.test/auth/invite/${CODE}abc`]) {
    assert.equal(inviteCodeFrom(text), null);
  }
});
