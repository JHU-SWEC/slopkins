import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeCursor, encodeCursor } from "../src/page-cursor";
import { PaginationError } from "../src/pagination";

const any = () => true;

test("cursors match what Buffer made, so pages already open keep working", () => {
  for (const parts of [["2026-12-01T10:00:00.123456Z", "42"], ["é", "ñandú 🍕"], ["???>>>", "~~~"], [""]]) {
    const old = Buffer.from(JSON.stringify([1, "feed:abc", ...parts])).toString("base64url");
    assert.equal(encodeCursor("feed:abc", parts), old);
    assert.deepEqual(decodeCursor(old, "feed:abc", parts.map(() => any)), parts);
  }
});

test("a cursor for another list, or a broken one, is refused", () => {
  const token = encodeCursor("feed:abc", ["1"]);
  for (const [value, scope, checks] of [
    [token, "feed:other", [any]], [token, "feed:abc", [any, any]], [token, "feed:abc", [() => false]],
    ["a", "feed:abc", [any]], ["!!", "feed:abc", [any]], [null, "feed:abc", [any]], ["x".repeat(1025), "feed:abc", [any]],
  ] as const) {
    assert.throws(() => decodeCursor(value, scope, [...checks]), PaginationError);
  }
});
