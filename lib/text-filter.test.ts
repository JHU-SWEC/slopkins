import assert from "node:assert/strict";
import test from "node:test";
import { BLOCKED_TEXT_MESSAGE, isBlockedText } from "./text-filter";

test("isBlockedText is true only for the text filter's SK001", () => {
  assert.equal(isBlockedText({ code: "SK001" }), true);
  assert.equal(isBlockedText({ code: "sk001" }), false);
  assert.equal(isBlockedText({ code: "23505" }), false);
  assert.equal(isBlockedText({ code: "P0001" }), false);
  assert.equal(isBlockedText({}), false);
  assert.equal(isBlockedText(null), false);
  assert.equal(isBlockedText(undefined), false);
  assert.ok(BLOCKED_TEXT_MESSAGE.length > 0);
});
