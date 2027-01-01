import assert from "node:assert/strict";
import test from "node:test";
import { loginPath, safeReturnPath } from "./return-path";

test("signing in returns to the page it was started from, with its day", () => {
  for (const path of ["/dining/ffc?date=2026-12-09", "/u/sam", "/rank", "/explore?q=chicken%20rice"]) {
    assert.equal(safeReturnPath(path), path);
    assert.equal(new URL(loginPath(path), "https://slopkins.example").searchParams.get("next"), path);
  }
});

test("signing in never returns to another site", () => {
  const bad = ["https://evil.example", "//evil.example", "/\\evil.example", "/.//evil.example", "/a/..//evil.example",
    "/\t/evil.example", "javascript:alert(1)", "evil.example", "", undefined, null, ["/feed"], `/${"a".repeat(600)}`];
  for (const path of bad) {
    assert.equal(safeReturnPath(path), null, String(path));
  }
});

test("the sign-in pages themselves aren't somewhere to return to", () => {
  for (const path of ["/", "/login", "/login?next=/login", "/auth/callback?code=1", "/account-deleted"]) {
    assert.equal(safeReturnPath(path), null, path);
    assert.equal(loginPath(path), "/login");
  }
});
