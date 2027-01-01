import assert from "node:assert/strict";
import test from "node:test";
import { beforeFirstMeal, lastStartedIndex } from "../src/hours";

const tabs = (["breakfast", "lunch", "dinner"] as const).map((meal) => ({ meal, dishes: [1] }));
// A Wednesday (EST), so FFC serves 7–11, 11–2 and 5–10.
const at = (time: string) => new Date(`2026-12-09T${time}:00-05:00`);

test("logging opens on the meal that started most recently", () => {
  for (const [time, index] of [["07:30", 0], ["12:00", 1], ["14:05", 1], ["16:59", 1], ["17:00", 2], ["22:10", 2]] as const) {
    assert.equal(lastStartedIndex("ffc", tabs, at(time)), index, time);
  }
});

test("before breakfast nothing has started, so the last meal was yesterday's", () => {
  for (const time of ["00:30", "06:59"]) {
    assert.equal(lastStartedIndex("ffc", tabs, at(time)), -1, time);
    assert.equal(beforeFirstMeal("ffc", tabs, at(time)), true, time);
  }
  assert.equal(beforeFirstMeal("ffc", tabs, at("07:00")), false);
  assert.equal(beforeFirstMeal("ffc", tabs, at("23:00")), false);
});

test("a meal with no food posted is skipped, and halls without meals have none", () => {
  const noLunch = tabs.map((tab) => (tab.meal === "lunch" ? { ...tab, dishes: [] } : tab));
  assert.equal(lastStartedIndex("ffc", noLunch, at("14:05")), 0);
  const kitchens = [{ meal: null, dishes: [1] }];
  assert.equal(lastStartedIndex("levering", kitchens, at("14:05")), -1);
  assert.equal(beforeFirstMeal("levering", kitchens, at("06:00")), false);
});
