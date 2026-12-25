import assert from "node:assert/strict";
import { test } from "node:test";
import { appPath } from "@slopkins/core/links";

const CODE = "0b88250a-1234-4abc-8def-0123456789ab";

test("links the app has a screen for", () => {
  for (const [link, screen] of [
    ["/post/12", "/post/12"],
    ["/post/12?comment=34&utm_source=x#top", "/post/12?comment=34"],
    ["/u/Maya_1/", "/u/maya_1"],
    ["/u/maya_1/followers", "/u/maya_1/followers"],
    ["/dining", "/dining"],
    ["/dining/ffc?date=2026-12-01", "/dining/ffc?date=2026-12-01"],
    [`/auth/invite/${CODE.toUpperCase()}`, `/auth/invite/${CODE}`],
  ]) assert.equal(appPath(link), screen);
});

test("a bad extra is dropped, a bad id isn't opened", () => {
  assert.equal(appPath("/post/12?comment=1;drop"), "/post/12");
  assert.equal(appPath("/dining/ffc?date=../../x"), "/dining/ffc");
  for (const link of [
    "", "/", "/post", "/post/abc", "/post/0", "/post/12/edit", "/post/99999999999999999999", "/u/a", "/u/%2e%2e", "/u/maya_1/x",
    "/dining/nowhere", "/dining/ffc/details", "/auth/callback?code=1", "/auth/invite/x", "/login", "/settings/delete-account", "/profile",
  ]) assert.equal(appPath(link), null, link);
});
