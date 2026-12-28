import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteIn } from "./invite";

const CODE = "0b88250a-1234-4abc-8def-0123456789ab";
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28);
const saved = (at: unknown, code: unknown = CODE) => JSON.stringify({ code, at });

test("an invite counts for a week", () => {
  assert.equal(inviteIn(saved(NOW - 6 * DAY), NOW), CODE);
  assert.equal(inviteIn(saved(NOW - 8 * DAY), NOW), null);
});

test("one dated ahead of now, after the clock was wrong, never counts", () => {
  assert.equal(inviteIn(saved(NOW + DAY), NOW), null);
  assert.equal(inviteIn(saved(NOW + 365 * DAY), NOW + 30 * DAY), null);
});

test("anything odd is no invite", () => {
  for (const text of [null, "", "{", saved(undefined), saved("yesterday"), saved(NOW, "nope"), saved(NOW, 12)]) {
    assert.equal(inviteIn(text, NOW), null, String(text));
  }
});
