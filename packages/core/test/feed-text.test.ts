import assert from "node:assert/strict";
import { test } from "node:test";
import { mealWhen, splitMentions, typedMention } from "../src/feed/text.ts";

const now = Date.parse("2026-12-16T17:00:00Z"); // Wednesday noon in Baltimore

test("a post says when it was eaten only if it was logged later", () => {
  const at = "2026-12-16T16:00:00Z";
  assert.equal(mealWhen({ meal: "dinner", eatenOn: "2026-12-16", at }, now), "Dinner");
  assert.equal(mealWhen({ meal: "dinner", eatenOn: "2026-12-15", at }, now), "Dinner yesterday");
  assert.equal(mealWhen({ meal: "lunch", eatenOn: "2026-12-13", at }, now), "Lunch on Sunday");
  assert.equal(mealWhen({ meal: "lunch", eatenOn: "2026-12-06", at }, now), "Lunch on Dec 6");
  assert.equal(mealWhen({ meal: null, eatenOn: "2026-12-15", at }, now), "Yesterday");
  assert.equal(mealWhen({ meal: null, at }, now), "");
});

test("only real accounts become mentions", () => {
  assert.deepEqual(splitMentions("hey @Sam_1, ask @nobody", ["sam_1"]), [
    { text: "hey " }, { text: "@Sam_1", username: "sam_1" }, { text: ", ask @nobody" },
  ]);
  assert.deepEqual(splitMentions("mail me@sam.com", ["sam"]), [{ text: "mail me@sam.com" }]);
  assert.deepEqual(splitMentions("@sam", ["sam"]), [{ text: "@sam", username: "sam" }]);
});

test("the name being typed after an @", () => {
  assert.equal(typedMention("hi @sa"), "sa");
  assert.equal(typedMention("@"), "");
  assert.equal(typedMention("me@sa"), null);
  assert.equal(typedMention("hi @sam "), null);
});
