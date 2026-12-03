import assert from "node:assert/strict";
import test from "node:test";
import { plateTitle, type PlateDish } from "./plate-title";

const salad = { tab: "lunch", station: "Salad Bar" };
const omelet = { tab: "breakfast", station: "Omelet Bar" };
const items = (names: string[], source?: PlateDish["source"]) => names.map((name, id) => ({ id, name, source }));

const saladNames = ["spinach", "feta", "tomato", "cucumber", "olives", "vinaigrette"];
const examples: Array<{ title: string; dishes: PlateDish[]; meal?: string }> = [
  { title: "Feta & Olive Salad", dishes: items(saladNames, salad), meal: "lunch" },
  { title: "Feta, Spinach & Olives", dishes: items(saladNames) },
  { title: "Mushroom & Cheddar Omelet", dishes: items(["eggs", "mushroom", "cheddar", "onions", "peppers"], omelet), meal: "breakfast" },
  { title: "Tofu, Rice & Kimchi", dishes: items(["tofu", "rice", "kimchi"], { ...omelet, tab: "lunch" }), meal: "lunch" },
  { title: "Grilled Chicken with Rice", dishes: items(["grilled chicken breast", "rice pilaf", "broccoli", "roll", "butter"]) },
  { title: "Cheese Pizza & Fried Chicken", dishes: items(["cheese pizza", "fried chicken", "apple"]) },
  { title: "Cheese Pizza", dishes: items(["cheese pizza", "Cheese Pizza", " "]) },
  { title: "Vegan Lasagna", dishes: items(["vegan roasted butternut squash and wild mushroom lasagna"]) },
  { title: "Dining Hall Plate", dishes: items(["   "]) },
  { title: "Pâté & Za’atar", dishes: items(["za’atar", "pâté"]) },
  { title: "Butter Chicken with Rice", dishes: items(["butter chicken", "rice", "onions"], { tab: "lunch", station: "BYOB" }) },
  { title: "Turkey Sandwich & Bagel", dishes: items(["bagel", "turkey sandwich"], { tab: "lunch", station: "Bagel Bar" }) },
  { title: "Feta & Spinach", dishes: [{ id: 1, name: "feta", source: { ...salad, tab: "dinner" } }, { id: 2, name: "spinach", source: salad }] },
  { title: "Feta & Spinach", dishes: [{ id: 1, name: "feta" }, { id: 2, name: "spinach", source: salad }] },
  { title: "Feta & Olive Salad · Fried Chicken", dishes: [...items(saladNames, salad), { id: 8, name: "fried chicken" }], meal: "lunch" },
  { title: "Greek Salad & Feta", dishes: items(["Greek\n\tSalad", "feta"]) },
];

for (const { title, dishes, meal } of examples) {
  test(`formats and stabilizes ${title}`, () => {
    assert.equal(plateTitle(dishes, meal), title);
    assert.equal(plateTitle(dishes.toReversed(), meal), title);
    assert.ok(title.length <= 50);
    assert.doesNotMatch(title, /[\r\n]/);
  });
}
