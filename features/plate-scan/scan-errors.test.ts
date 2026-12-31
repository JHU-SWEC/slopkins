import assert from "node:assert/strict";
import test from "node:test";
import { explain, STEPS } from "./scan-errors";

test("an unreadable photo is not blamed on the network while offline", () => {
  assert.match(explain(STEPS.photo, "EncodingError: bad image", false), /open that photo/);
  assert.match(explain(STEPS.analyze, "Error: boom", false), /Couldn't scan that photo/);
});

test("downloads that fail while offline say so", () => {
  assert.match(explain(STEPS.model, "TypeError: Failed to fetch", false), /offline/);
  assert.match(explain(STEPS.dishes, "network", false), /offline/);
});

test("memory and storage errors keep their own messages", () => {
  assert.match(explain(STEPS.analyze, "RangeError: Array buffer allocation failed"), /ran out of memory/);
  assert.match(explain(STEPS.model, "QuotaExceededError"), /free storage/);
});
