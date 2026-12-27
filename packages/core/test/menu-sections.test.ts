import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSections, plateSentence } from "../src/dining/sections.ts";
import type { MenuDish, MenuTab, Nutrition } from "../src/menu-types.ts";

const dish = (id: number, name: string, station: string, isMain: boolean, protein: number | null = null): MenuDish => ({
  id, name, station, isMain, calories: null, nutrition: { protein } as Nutrition, servingSize: null, servingGrams: null, tags: [],
});
const tab: MenuTab = {
  label: "Lunch", meal: "lunch", menuTypeSlug: "lunch", staples: [4],
  dishes: [
    dish(1, "Butter Chicken", "Global", true, 20), dish(2, "Beef Chili", "Global", true, 30),
    dish(3, "Rice", "Sides", false), dish(4, "Lettuce", "Salad Bar", false), dish(2, "Beef Chili", "Grill", true, 30),
  ],
};
const names = (dishes: MenuDish[]) => dishes.map((d) => d.name);

test("the best-liked mains come first, everyday dishes last, and each dish once", () => {
  const { headline, rest, staples } = buildSections(tab, { 2: { score: 8, plates: 3 }, 1: { score: 5, plates: 1 } }, "", "menu", "serving", "today", null);
  assert.deepEqual(headline.map((s) => [s.title, names(s.dishes)]), [["Best today", ["Beef Chili"]], ["Mains", ["Butter Chicken"]]]);
  assert.deepEqual(rest.map(([station, dishes]) => [station, names(dishes)]), [["Sides", ["Rice"]]]);
  assert.deepEqual(staples.map(([station]) => station), ["Salad Bar"]);
});

test("sorting by a nutrient ranks everything new today, unknown amounts last", () => {
  const { headline } = buildSections(tab, {}, "", "protein", "serving", "today", null);
  assert.deepEqual(names(headline[0].dishes), ["Beef Chili", "Butter Chicken", "Rice"]);
});

test("search looks at names and stations", () => {
  assert.equal(buildSections(tab, {}, "salad", "menu", "serving", "today", null).staplesCount, 1);
  assert.equal(buildSections(tab, {}, "pizza", "menu", "serving", "today", null).empty, true);
});

test("a long plate names three dishes and counts the rest", () => {
  assert.equal(plateSentence(["A"]), "A");
  assert.equal(plateSentence(["A", "B", "C", "D"]), "A, B, C & D");
  assert.equal(plateSentence(["A", "B", "C", "D", "E"]), "A, B, C & 2 more");
});
