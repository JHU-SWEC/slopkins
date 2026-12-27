import assert from "node:assert/strict";
import { test } from "node:test";
import { pushMessage, type PushToSend } from "./message";

const push = (over: Partial<PushToSend>): PushToSend => ({
  kind: "comment", tokens: [], mealId: 12, commentId: 34, username: "maya", name: "Maya Chen", meal: "lunch", hall: "FFC", body: "looks  good\n", ...over,
});

test("each kind says who did what and opens the right screen", () => {
  assert.deepEqual(pushMessage(push({})), {
    title: "Maya Chen commented on your lunch at FFC", body: "looks good", data: { path: "/post/12?comment=34" },
  });
  assert.equal(pushMessage(push({ kind: "reply" })).title, "Maya Chen replied to you");
  assert.deepEqual(pushMessage(push({ kind: "like", commentId: null, body: null, meal: null })), {
    title: "Maya Chen", body: "Liked your meal at FFC", data: { path: "/post/12" },
  });
  // A text post has no hall.
  assert.equal(pushMessage(push({ kind: "like", commentId: null, body: null, meal: null, hall: null })).body, "Liked your post");
  assert.equal(pushMessage(push({ meal: null, hall: null })).title, "Maya Chen commented on your post");
  assert.deepEqual(pushMessage(push({ kind: "follow", mealId: null, commentId: null, meal: null, hall: null, body: null })), {
    title: "Maya Chen", body: "Started following you", data: { path: "/u/maya" },
  });
});

test("a long comment is cut between characters", () => {
  const { body } = pushMessage(push({ body: "🍕".repeat(500) }));
  assert.equal([...body].length, 180);
  assert.equal([...body].at(-2), "🍕");
});
