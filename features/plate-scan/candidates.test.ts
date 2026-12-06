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
