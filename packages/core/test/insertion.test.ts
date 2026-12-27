import assert from "node:assert/strict";
import test from "node:test";
import {
  SENTIMENT_ORDER,
  applyAnswer,
  beginSearch,
  getFinalRank,
  getMaxComparisons,
  getMiddle,
  getNextComparison,
  getSentimentGroup,
} from "../src/ranking/insertion";
import type { Sentiment } from "../src/ranking/types";

type Item = { id: number; sentiment: Sentiment; score: number };

/** A group of `size` items, best first (higher score = better). */
const groupOf = (size: number, sentiment: Sentiment = "liked"): Item[] =>
  Array.from({ length: size }, (_, i) => ({ id: i, sentiment, score: 100 - i }));

/** Runs a whole search where the new item truly belongs at `target`. */
function insert(group: Item[], target: number) {
  let range = beginSearch(group);
  let questions = 0;
  for (let next = getNextComparison(group, range); next; next = getNextComparison(group, range)) {
    questions++;
    // The new item beats every item at or below its true spot.
    range = applyAnswer(range, group.indexOf(next) >= target);
  }
  assert.equal(range.low, range.high);
  return { position: range.low, questions };
}

test("binary insertion finds every position within the max number of questions", () => {
  for (let size = 0; size <= 33; size++) {
    const group = groupOf(size);
    for (let target = 0; target <= size; target++) {
      const { position, questions } = insert(group, target);
      assert.equal(position, target, `size ${size}, target ${target}`);
      assert.ok(questions <= getMaxComparisons(group), `size ${size}, target ${target}: ${questions} questions`);
    }
  }
});

test("an empty group asks nothing and inserts at 0", () => {
  const range = beginSearch([]);
  assert.deepEqual(range, { low: 0, high: 0 });
  assert.equal(getNextComparison([], range), null);
  assert.equal(getMaxComparisons([]), 0);
});

test("max comparisons is ceil(log2(n + 1))", () => {
  assert.deepEqual([1, 2, 3, 4, 7, 8, 15, 16].map((n) => getMaxComparisons(groupOf(n))), [1, 2, 2, 3, 3, 4, 4, 5]);
});

test("a tie places the new item right above the item it was compared with", () => {
  const group = groupOf(5);
  const range = beginSearch(group);
  const middle = getMiddle(range);
  assert.equal(getNextComparison(group, range), group[middle]);
  const tied = applyAnswer(range, null);
  assert.deepEqual(tied, { low: middle, high: middle });
  assert.equal(getNextComparison(group, tied), null);

  // A tie later in the search, after one loss.
  const narrowed = applyAnswer(range, false);
  assert.deepEqual(narrowed, { low: middle + 1, high: 5 });
  const next = getMiddle(narrowed);
  assert.deepEqual(applyAnswer(narrowed, null), { low: next, high: next });
});

test("winning narrows to the top half, losing to the bottom half", () => {
  assert.deepEqual(applyAnswer({ low: 0, high: 4 }, true), { low: 0, high: 2 });
  assert.deepEqual(applyAnswer({ low: 0, high: 4 }, false), { low: 3, high: 4 });
  assert.deepEqual(applyAnswer({ low: 3, high: 4 }, true), { low: 3, high: 3 });
});

test("getSentimentGroup keeps one sentiment, best first, without changing the input", () => {
  const items: Item[] = [
    { id: 1, sentiment: "fine", score: 5 },
    { id: 2, sentiment: "liked", score: 8 },
    { id: 3, sentiment: "fine", score: 6.5 },
    { id: 4, sentiment: "disliked", score: 1 },
    { id: 5, sentiment: "liked", score: 9.5 },
  ];
  const before = items.map((item) => item.id);
  assert.deepEqual(getSentimentGroup(items, "liked").map((item) => item.id), [5, 2]);
  assert.deepEqual(getSentimentGroup(items, "fine").map((item) => item.id), [3, 1]);
  assert.deepEqual(getSentimentGroup(items, "disliked").map((item) => item.id), [4]);
  assert.deepEqual(items.map((item) => item.id), before);
});

test("getFinalRank counts every item in better groups", () => {
  assert.deepEqual(SENTIMENT_ORDER, ["liked", "fine", "disliked"]);
  const items = [...groupOf(3, "liked"), ...groupOf(2, "fine"), ...groupOf(4, "disliked")];
  assert.equal(getFinalRank(items, "liked", 0), 1);
  assert.equal(getFinalRank(items, "liked", 3), 4);
  assert.equal(getFinalRank(items, "fine", 0), 4);
  assert.equal(getFinalRank(items, "fine", 2), 6);
  assert.equal(getFinalRank(items, "disliked", 4), 10);
  assert.equal(getFinalRank([], "disliked", 0), 1);
});
