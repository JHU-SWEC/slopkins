import assert from "node:assert/strict";
import test from "node:test";
import { parseWeek } from "../../lib/menu-parse";
import { stationItems } from "./candidates";
import { suggest } from "./score";

test("ranks visible ingredients within one station and merges varying food IDs", () => {
  const date = "2026-12-03";
  const menu = parseWeek({ days: [{ date, menu_items: [
    { is_station_header: true, text: "Salad Bar" },
    { food: { id: 1, name: "Shredded Iceberg Lettuce" } },
    { food: { id: 2, name: "Shredded Iceberg Lettuce" } },
    { food: { id: 3, name: "Carrot Sticks" } },
    { food: { id: 4, name: "Ranch Dressing" } },
    { is_station_header: true, text: "Omelet Bar" },
    { food: { id: 5, name: "Cheese" } },
  ] }] })[date];

  const aligned = Float32Array.of(1, 0);
  const unrelated = Float32Array.of(0, 1);
  const vectors = new Map([[2, aligned], [3, unrelated], [4, aligned], [5, aligned]]);
  const chips = suggest(stationItems(menu, "Salad Bar", vectors), [aligned], { priorMain: 0, top: 6 });

  assert.deepEqual(chips.map(({ ids }) => ids), [[1, 2], [3]]);
});
