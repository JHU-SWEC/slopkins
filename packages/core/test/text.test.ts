import assert from "node:assert/strict";
import test from "node:test";
import { firstChars, isStorableText } from "../src/text";

test("isStorableText: refuses NUL and half an emoji, nothing else", () => {
  for (const text of ["", "plain", "Zoë Café", "😀 tacos", "👨‍👩‍👧", "a\nb\tc", "\u200b"]) assert.equal(isStorableText(text), true, JSON.stringify(text));
  for (const text of ["a\u0000b", "\u0000", "\ud83d", "x\ud83d", "\ude00x", "😀".slice(0, 1), "😀".slice(1), "\ude00\ud83d"]) {
    assert.equal(isStorableText(text), false, JSON.stringify(text));
  }
});

test("firstChars: counts and cuts by code point", () => {
  assert.equal(firstChars("abc", 5), "abc");
  assert.equal(firstChars("abcdef", 3), "abc");
  const name = "a".repeat(49) + "😀";
  assert.equal(name.length, 51);
  assert.equal(firstChars(name, 50), name, "50 characters, though .length says 51");
  assert.equal(firstChars("a".repeat(50) + "😀", 50), "a".repeat(50));
  assert.equal(isStorableText(firstChars("😀😀😀", 2)), true);
});
