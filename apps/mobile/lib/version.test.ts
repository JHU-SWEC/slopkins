import assert from "node:assert/strict";
import { test } from "node:test";
import { isOlder } from "./version";

test("isOlder compares by number, not by letter", () => {
  assert.equal(isOlder("1.9.0", "1.10.0"), true);
  assert.equal(isOlder("1.10.0", "1.9.0"), false);
  assert.equal(isOlder("1.0.0", "1.0.0"), false);
  assert.equal(isOlder("1.0", "1.0.1"), true);
  assert.equal(isOlder("2", "1.9.9"), false);
  assert.equal(isOlder("0.0.0", "1.0.0"), true);
});
