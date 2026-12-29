import assert from "node:assert/strict";
import { test } from "node:test";
import { toggled } from "./plate-picks";

const rice = { id: 1, name: "Rice" };
const beans = { id: 2, name: "Beans" };

test("a dish that isn't on the plate goes on the end", () => {
  assert.deepEqual(toggled([rice], beans), [rice, beans]);
});

test("a dish that's on the plate comes off", () => {
  assert.deepEqual(toggled([rice, beans], rice), [beans]);
});

test("two quick taps on one dish end where they started, never with it twice", () => {
  assert.deepEqual(toggled(toggled([], rice), rice), []);
});
