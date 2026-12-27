import assert from "node:assert/strict";
import test from "node:test";
import { SCORE_RANGES, bandOf, formatScore, sentimentScore } from "../src/ranking/score";
import type { Sentiment } from "../src/ranking/types";

const sentiments: Sentiment[] = ["liked", "fine", "disliked"];

/** public.sentiment_score from supabase/migrations/20261118120000_meal_logging_and_ranking.sql. */
function sqlSentimentScore(sentiment: Sentiment, position: number, groupSize: number) {
  if (sentiment === "liked") return 10 - (3 * position) / groupSize;
  if (sentiment === "fine") return 7 - (3 * position) / groupSize;
  return 4 - (4 * position) / groupSize;
}

test("bands are liked 7–10, fine 4–7, disliked 0–4", () => {
  assert.deepEqual(SCORE_RANGES, {
    liked: { min: 7, max: 10 },
    fine: { min: 4, max: 7 },
    disliked: { min: 0, max: 4 },
  });
});

test("sentimentScore mirrors the SQL function public.sentiment_score", () => {
  for (const sentiment of sentiments) {
    for (let size = 1; size <= 40; size++) {
      for (let position = 0; position < size; position++) {
        const ts = sentimentScore(sentiment, position, size);
        const sql = sqlSentimentScore(sentiment, position, size);
        assert.ok(Math.abs(ts - sql) < 1e-9, `${sentiment} ${position}/${size}: ${ts} vs ${sql}`);
      }
    }
  }
});

test("a group spreads from the band's max down, staying above its min, in list order", () => {
  for (const sentiment of sentiments) {
    const { min, max } = SCORE_RANGES[sentiment];
    for (let size = 1; size <= 25; size++) {
      const scores = Array.from({ length: size }, (_, position) => sentimentScore(sentiment, position, size));
      assert.equal(scores[0], max);
      assert.ok(scores.at(-1)! > min, `${sentiment} bottom of ${size} is above ${min}`);
      for (let i = 1; i < size; i++) assert.ok(scores[i] < scores[i - 1]);
      // Every score lands back in its own band.
      for (const score of scores) assert.equal(bandOf(score), sentiment);
    }
  }
});

test("a worse sentiment never outscores a better one", () => {
  for (let a = 1; a <= 12; a++) {
    for (let b = 1; b <= 12; b++) {
      assert.ok(sentimentScore("liked", a - 1, a) > sentimentScore("fine", 0, b));
      assert.ok(sentimentScore("fine", a - 1, a) > sentimentScore("disliked", 0, b));
    }
  }
});

test("bandOf treats each band's lower bound as exclusive", () => {
  assert.equal(bandOf(10), "liked");
  assert.equal(bandOf(7.01), "liked");
  assert.equal(bandOf(7), "fine");
  assert.equal(bandOf(4.01), "fine");
  assert.equal(bandOf(4), "disliked");
  assert.equal(bandOf(0), "disliked");
});

test("formatScore shows one decimal", () => {
  assert.equal(formatScore(10), "10.0");
  assert.equal(formatScore(7), "7.0");
  assert.equal(formatScore(8.25), "8.3");
  assert.equal(formatScore(6.04), "6.0");
  assert.equal(formatScore(sentimentScore("liked", 1, 3)), "9.0");
});
