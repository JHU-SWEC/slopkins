import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { toggleOptions } from "./toggle";

type Toggle = { foodId: number; on: boolean };
const KEY = ["dish-list", "favorites"];

/** A list on a server whose answers come when the test says so. */
function setUp(saved: number[] = []) {
  const queries = new QueryClient();
  queries.setQueryData(KEY, [...saved]);
  const server = new Set(saved);
  const waiting: { input: Toggle; answer(ok: boolean): void }[] = [];
  const write = (input: Toggle) => new Promise<void>((resolve, reject) => {
    waiting.push({
      input,
      answer: (ok) => {
        if (!ok) return reject(new Error("offline"));
        if (input.on) server.add(input.foodId);
        else server.delete(input.foodId);
        resolve();
      },
    });
  });
  const failures: unknown[] = [];
  const options = toggleOptions(queries, KEY, write, { onFail: (error) => failures.push(error) });
  const tap = (input: Toggle) => queries.getMutationCache().build(queries, options).execute(input).catch(() => {});
  const list = () => [...(queries.getQueryData<number[]>(KEY) ?? [])].sort();
  return { queries, server, waiting, failures, tap, list };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("on, then off before the server answers, ends off even if the second answer is quicker", async () => {
  const { server, waiting, tap, list } = setUp();
  const done = [tap({ foodId: 1, on: true }), tap({ foodId: 1, on: false })];
  await tick();
  assert.deepEqual(list(), []);
  // Only the first write may be on its way; answer the newest first, as a quicker server would.
  while (waiting.length) {
    waiting.pop()!.answer(true);
    await tick();
  }
  await Promise.all(done);
  assert.deepEqual([...server], []);
  assert.deepEqual(list(), []);
});

test("a failed save undoes only its own dish, not one saved since", async () => {
  const { waiting, failures, tap, list } = setUp();
  const done = [tap({ foodId: 1, on: true }), tap({ foodId: 2, on: true })];
  await tick();
  assert.deepEqual(list(), [1, 2]);
  waiting.shift()!.answer(false);
  await tick();
  assert.deepEqual(list(), [2]);
  assert.equal(failures.length, 1);
  waiting.shift()!.answer(true);
  await Promise.all(done);
  assert.deepEqual(list(), [2]);
});

test("a failed remove brings back only that dish, not others removed meanwhile", async () => {
  const { waiting, tap, list } = setUp([1, 2, 3]);
  const done = [tap({ foodId: 1, on: false }), tap({ foodId: 2, on: false })];
  await tick();
  waiting.shift()!.answer(false);
  await tick();
  assert.deepEqual(list(), [1, 3]);
  waiting.shift()!.answer(true);
  await Promise.all(done);
});

test("a failure doesn't undo a dish tapped again since", async () => {
  const { waiting, tap, list } = setUp();
  const done = [tap({ foodId: 1, on: true }), tap({ foodId: 1, on: false }), tap({ foodId: 1, on: true })];
  await tick();
  assert.deepEqual(list(), [1]);
  waiting.shift()!.answer(false);
  await tick();
  assert.deepEqual(list(), [1], "the last tap was on");
  while (waiting.length) {
    waiting.shift()!.answer(true);
    await tick();
  }
  await Promise.all(done);
});

test("the list is loaded again once the last write is done, not before", async () => {
  const { queries, waiting, tap } = setUp();
  const done = [tap({ foodId: 1, on: true }), tap({ foodId: 2, on: true })];
  await tick();
  waiting.shift()!.answer(true);
  await tick();
  assert.equal(queries.getQueryState(KEY)?.isInvalidated, false, "a refetch now would drop dish 2 from the screen");
  waiting.shift()!.answer(true);
  await Promise.all(done);
  assert.equal(queries.getQueryState(KEY)?.isInvalidated, true);
});
