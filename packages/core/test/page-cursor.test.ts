import assert from "node:assert/strict";
import test from "node:test";
import { decodeCursor, encodeCursor, isBigintId, isCalendarDate, isTimestamp, isUuid } from "../src/page-cursor";
import { PaginationError } from "../src/pagination";

const uuid = "5acf5a3a-f2f7-4c1e-9a3b-0123456789ab";
const checks = [isTimestamp, isBigintId];
const invalid = (error: unknown) => error instanceof PaginationError && error.status === 400;

test("a cursor round-trips its parts", () => {
  const parts = ["2026-12-27T15:04:05.123456+00:00", "42"];
  const token = encodeCursor("feed", parts);
  assert.match(token, /^[\w-]+$/);
  assert.deepEqual(decodeCursor(token, "feed", checks), parts);
  assert.deepEqual(decodeCursor(encodeCursor("posts", [uuid]), "posts", [isUuid]), [uuid]);
  assert.deepEqual(decodeCursor(encodeCursor("none", []), "none", []), []);
});

test("a cursor from another list, with the wrong parts, or tampered with is refused", () => {
  const token = encodeCursor("feed", ["2026-12-27T15:04:05Z", "42"]);
  assert.throws(() => decodeCursor(token, "posts", checks), invalid);
  assert.throws(() => decodeCursor(token, "feed", [isTimestamp]), invalid);
  assert.throws(() => decodeCursor(token, "feed", [isTimestamp, isUuid]), invalid);
  assert.throws(() => decodeCursor(encodeCursor("feed", ["2026-12-27T15:04:05Z", "0"]), "feed", checks), invalid);
  assert.throws(() => decodeCursor(token.slice(0, -2), "feed", checks), invalid);
  assert.throws(() => decodeCursor(null, "feed", checks), invalid);
  assert.throws(() => decodeCursor("", "feed", checks), invalid);
  assert.throws(() => decodeCursor("not a token!", "feed", checks), invalid);
  assert.throws(() => decodeCursor("a".repeat(1025), "feed", checks), invalid);
  const wrongVersion = Buffer.from(JSON.stringify([2, "feed", "2026-12-27T15:04:05Z", "42"])).toString("base64url");
  assert.throws(() => decodeCursor(wrongVersion, "feed", checks), invalid);
  const notArray = Buffer.from(JSON.stringify({ 0: 1, 1: "feed" })).toString("base64url");
  assert.throws(() => decodeCursor(notArray, "none", []), invalid);
  const numberPart = Buffer.from(JSON.stringify([1, "feed", "2026-12-27T15:04:05Z", 42])).toString("base64url");
  assert.throws(() => decodeCursor(numberPart, "feed", checks), invalid);
});

test("isCalendarDate accepts only real YYYY-MM-DD dates", () => {
  assert.equal(isCalendarDate("2026-12-27"), true);
  assert.equal(isCalendarDate("2028-02-29"), true);
  assert.equal(isCalendarDate("2026-02-29"), false);
  assert.equal(isCalendarDate("2026-13-01"), false);
  assert.equal(isCalendarDate("0000-01-01"), false);
  assert.equal(isCalendarDate("2026-1-01"), false);
  assert.equal(isCalendarDate("2026-12-27T00:00:00Z"), false);
});

test("isTimestamp accepts Postgres and ISO timestamps", () => {
  for (const value of [
    "2026-12-27T15:04:05Z",
    "2026-12-27 15:04:05+00",
    "2026-12-27T15:04:05.123456+00:00",
    "2026-12-27T23:59:59-05:00",
    "2026-12-27T00:00:00.1Z",
  ]) assert.equal(isTimestamp(value), true, value);
  for (const value of [
    "2026-12-27",
    "2026-12-27T24:00:00Z",
    "2026-12-27T15:60:00Z",
    "2026-02-30T15:04:05Z",
    "2026-12-27T15:04:05",
    "2026-12-27T15:04:05.1234567Z",
  ]) assert.equal(isTimestamp(value), false, value);
});

test("isBigintId accepts positive Postgres bigints only", () => {
  assert.equal(isBigintId("1"), true);
  assert.equal(isBigintId("9223372036854775807"), true);
  assert.equal(isBigintId("9223372036854775808"), false);
  assert.equal(isBigintId("10000000000000000000"), false);
  assert.equal(isBigintId("0"), false);
  assert.equal(isBigintId("-1"), false);
  assert.equal(isBigintId("01"), false);
  assert.equal(isBigintId("1.5"), false);
});

test("isUuid", () => {
  assert.equal(isUuid(uuid), true);
  assert.equal(isUuid(uuid.toUpperCase()), true);
  assert.equal(isUuid(uuid.slice(1)), false);
  assert.equal(isUuid(`${uuid}0`), false);
  assert.equal(isUuid(uuid.replace("-", "")), false);
});

const any = () => true;

test("cursors match what Buffer made, so pages already open keep working", () => {
  for (const parts of [["2026-12-01T10:00:00.123456Z", "42"], ["é", "ñandú 🍕"], ["???>>>", "~~~"], [""]]) {
    const old = Buffer.from(JSON.stringify([1, "feed:abc", ...parts])).toString("base64url");
    assert.equal(encodeCursor("feed:abc", parts), old);
    assert.deepEqual(decodeCursor(old, "feed:abc", parts.map(() => any)), parts);
  }
});
