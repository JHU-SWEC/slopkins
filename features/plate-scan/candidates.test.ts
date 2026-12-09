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

test("close same-family dishes share one dropdown; distant ones and other foods keep their rows", () => {
  const dishes = [
    { id: 1, name: "Jerk Chicken", station: "Hot Line", isMain: true },
    { id: 2, name: "Grilled Chicken Breast", station: "Grill", isMain: true },
    { id: 3, name: "Chicken Noodle Soup", station: "Soup", isMain: true },
    { id: 4, name: "Steamed Rice", station: "Hot Line", isMain: false },
  ];
  // Orthogonal vectors so nothing groups as a lookalike; the crop sets each score.
  const axis = (i: number) => Float32Array.from({ length: 4 }, (_, j) => (j === i ? 1 : 0));
  const embeddings = new Map(dishes.map(({ id }, i) => [id, axis(i)]));
  // CLIP logit scale is 100, so a 0.01 cosine gap is a factor of e (< 3) and 0.05 is ~150.
  const crop = Float32Array.of(0.5, 0.49, 0.44, 0.48);
  const norm = Math.hypot(...crop);
  const chips = suggest(
    buildCandidates(dishes, "lunch", embeddings, {}),
    [crop.map((x) => x / norm)],
    { priorMain: 0, mergeFamilies: true },
  );

  assert.deepEqual(chips.map(({ label, alternates, family }) => [label, alternates.map((a) => a.label), family]), [
    ["Jerk Chicken", ["Grilled Chicken Breast"], "chicken"],
    ["Steamed Rice", [], undefined],
    ["Chicken Noodle Soup", [], undefined],
  ]);
  // Off by default (station items show as plain buttons).
  assert.equal(suggest(buildCandidates(dishes, "lunch", embeddings, {}), [crop.map((x) => x / norm)], { priorMain: 0 }).length, 4);
});
