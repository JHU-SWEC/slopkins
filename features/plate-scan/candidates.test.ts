import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCandidates } from "./candidates";
import { suggest } from "./score";

test("a null-meal chip credits only its selectable exact ID", () => {
  const dishes = [
    { id: -1, name: "Egg Sandwich", station: "Food", isMain: true },
    { id: -2, name: "Egg-Sandwich", station: "Food", isMain: true },
  ];
  const vector = new Float32Array([1, 0]);
  const topIds = (ids: number[]) => suggest(
    buildCandidates(dishes, null, new Map(ids.map((id) => [id, vector])), {}),
    [vector],
    { priorMain: 0 },
  ).map((chip) => chip.ids);

  assert.deepEqual(topIds([-1, -2]), [[-1]]);
  assert.deepEqual(topIds([-2]), [[-2]]);
  assert.deepEqual(topIds([]), []);
});

test("a matching fruit vector can bring Nature Bar into the first pass", () => {
  const dishes = [
    { id: 1, name: "Fresh Watermelon", station: "Nature Bar", isMain: false },
    { id: 2, name: "Fresh Pineapple", station: "Nature Bar", isMain: false },
    { id: 3, name: "Roasted Chicken", station: "Hot Line", isMain: true },
    { id: 4, name: "Chocolate Syrup", station: "Nature Bar", isMain: false },
  ];
  const fruit = Float32Array.of(1, 0, 0);
  const chicken = Float32Array.of(0.6, 0.8, 0);
  const generic = Float32Array.of(0, 0, 1);
  const embeddings = new Map([[2, generic], [3, chicken], [4, fruit]]);
  const rank = (crop: Float32Array) => suggest(
    buildCandidates(dishes, "lunch", embeddings, { "Nature Bar": generic }),
    [crop],
    { priorMain: 0 },
  );

  assert.equal(rank(fruit)[0].label, "Roasted Chicken");
  embeddings.set(1, fruit);
  assert.deepEqual(rank(fruit).map(({ label, alternates }) => [label, alternates]), [
    ["Nature Bar", []],
    ["Roasted Chicken", []],
  ]);
  assert.equal(rank(chicken)[0].label, "Roasted Chicken");
});
