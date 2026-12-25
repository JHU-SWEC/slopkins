import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAnswer, beginSearch, getMaxComparisons, getNextComparison } from "../src/ranking/insertion";
import { bandOf, SCORE_RANGES, sentimentScore } from "../src/ranking/score";
import type { Sentiment } from "../src/ranking/types";

const group = (n: number) => Array.from({ length: n }, (_, i) => ({ sentiment: "liked" as const, score: 10 - i / 10, i }));

test("the search finds every spot within the promised number of questions", () => {
  for (let size = 0; size <= 20; size++) {
    for (let target = 0; target <= size; target++) {
      let range = beginSearch(group(size));
      let asked = 0;
      for (let other; (other = getNextComparison(group(size), range)); asked++) range = applyAnswer(range, target <= other.i);
      assert.equal(range.low, target);
      assert.ok(asked <= getMaxComparisons(group(size)));
    }
  }
});

test("a tie puts the new plate right above the one it tied with", () => {
  const plates = group(5);
  const range = applyAnswer(beginSearch(plates), null);
  assert.equal(range.low, 2);
  assert.equal(getNextComparison(plates, range), null);
});

test("scores stay inside their band and in order", () => {
  for (const sentiment of Object.keys(SCORE_RANGES) as Sentiment[]) {
    for (const size of [1, 2, 7, 40]) {
      const scores = Array.from({ length: size }, (_, i) => sentimentScore(sentiment, i, size));
      scores.forEach((score, i) => {
        assert.ok(score >= SCORE_RANGES[sentiment].min && score <= SCORE_RANGES[sentiment].max);
        if (i) assert.ok(score <= scores[i - 1]);
      });
    }
    assert.equal(bandOf(sentimentScore(sentiment, 0, 1)), sentiment);
  }
});
