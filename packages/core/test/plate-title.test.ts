import assert from "node:assert/strict";
import test from "node:test";
import { plateTitle, type PlateDish } from "../src/feed/plate-title";

const salad = { tab: "lunch", station: "Salad Bar" };
const omelet = { tab: "breakfast", station: "Omelet Bar" };
const items = (names: string[], source?: PlateDish["source"]) => names.map((name, id) => ({ id, name, source }));

const saladNames = ["spinach", "feta", "tomato", "cucumber", "olives", "vinaigrette"];
const examples: Array<{ title: string; dishes: PlateDish[]; meal?: string }> = [
  { title: "Feta & Olive Salad", dishes: items(saladNames, salad), meal: "lunch" },
  { title: "Feta, Spinach & Olives", dishes: items(saladNames) },
  { title: "Mushroom & Cheddar Omelet", dishes: items(["eggs", "mushroom", "cheddar", "onions", "peppers"], omelet), meal: "breakfast" },
  { title: "Tofu with Rice", dishes: items(["tofu", "rice", "kimchi"], { ...omelet, tab: "lunch" }), meal: "lunch" },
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
  // Real posts (2026-12-02 to 12-05), with their station tags.
  { title: "Moroccan Beef Stew with Parsley New Potatoes", dishes: [
    ...items(["Chopped Romaine Lettuce", "Diced Tofu", "Spring Mix", "Sunflower Seeds", "Caesar Dressing"], { tab: "nolans-dinner-2", station: "Salad Bar" }),
    ...items(["Sauteed Mushrooms and Onions", "Parsley New Potatoes", "Moroccan Beef Stew"], { tab: "nolans-dinner-2", station: "Nourish" }).map((dish) => ({ ...dish, id: dish.id + 10 })),
  ], meal: "lunch" },
  { title: "Fried Chicken, Salmon & Yogurt", dishes: items(["Plain Greek Yogurt", "Chocolate Chips", "Mixed Berries", "Chili Crisp Honey Fried Chicken", "Everything Bagel Crusted Salmon"]) },
  { title: "Sausage, Pancakes & Oatmeal", dishes: items(["Oatmeal", "Brown Sugar", "Buttermilk Pancakes", "Halal Chicken Breakfast Sausage", "Peas and Pearl Onions"]), meal: "breakfast" },
  { title: "Grilled Chicken Thighs, Fried Chicken & Yogurt", dishes: items(["Char Grilled Chicken Thighs", "Fresh Watermelon", "Spring Mix", "Plain Greek Yogurt", "Chocolate Chips", "Scalloped Potatoes", "Chili Crisp Honey Fried Chicken"]) },
  { title: "Bagel & Yogurt", dishes: items(["Cinnamon Raisin Bagel", "Spring Mix", "Plain Greek Yogurt", "Mixed Berries", "Red Wine Vinegar"]), meal: "breakfast" },
  { title: "Cheese Pizza & Pork Kielbasa", dishes: items(["Cheese Pizza", "Pork Kielbasa with Peppers and Onions"]) },
  // Shapes.
  { title: "Moroccan Beef Stew & Salad", dishes: items(["Caesar Dressing", "Chopped Romaine Lettuce", "Diced Tofu", "Moroccan Beef Stew"]) },
  { title: "Penne In Vodka Sauce with Garlic Bread", dishes: items(["penne in vodka sauce", "garlic bread", "parmesan cheese sauce"]) },
  { title: "Cheeseburger with French Fries", dishes: items(["ketchup", "cheeseburger", "french fries", "shredded lettuce"]) },
  { title: "Rice, Black Beans & Corn", dishes: items(["rice", "black beans", "corn", "plantains", "apple", "hot sauce"]) },
  { title: "Oatmeal", dishes: items(["brown sugar", "oatmeal", "raisins"]) },
  { title: "Pancakes", dishes: items(["maple syrup", "pancakes"]) },
  { title: "Ranch Dressing", dishes: items(["ranch dressing"]) },
];

const CONDIMENT_LEAD = /^(?:[\w’' -]*\b(?:Dressing|Sauce|Vinaigrette|Syrup|Gravy|Ketchup|Croutons|Seeds|Chips|Sugar)\b)(?:$|[,&·])/;

for (const { title, dishes, meal } of examples) {
  test(`formats and stabilizes ${title}`, () => {
    assert.equal(plateTitle(dishes, meal), title);
    assert.equal(plateTitle(dishes.toReversed(), meal), title);
    assert.ok(title.length <= 50);
    assert.doesNotMatch(title, /[\r\n]/);
    if (dishes.length > 1) assert.doesNotMatch(title, CONDIMENT_LEAD);
  });
}
