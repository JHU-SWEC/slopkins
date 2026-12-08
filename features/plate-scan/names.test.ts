// Run: npx tsx --test features/plate-scan/names.test.ts
// Names come from real FFC and Nolan's menus, outside build-your-own stations.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dishFamily, isComposite, isCondiment, normalizeName } from "./names";

const KEEP = [
  "Shredded Hashbrowns",
  "Cavatappi Pasta and Bolognese Sauce",
  "Penne Pasta and Alfredo Sauce",
  "Butter Chicken Pizza",
  "Buttered Egg Noodles",
  "Buttermilk Pancakes",
  "Buttermilk Biscuits",
  "Butternut Squash Soup",
  "Butter Pecan Ice Cream",
  "Red Velvet Cake with Cream Cheese Frosting",
  "Strawberry and Cream Cheese French Toast",
  "Macaroni Pasta and Vegan Cheese Sauce",
];

const DROP = [
  "Ranch Dressing",
  "Sausage Gravy",
  "Caramel Sauce",
  "Tartar Sauce",
  "Beef Pan Sauce",
  "Chipotle Mayo",
  "Salsa Verde",
  "Medium Salsa",
  "Lime Crema",
  "Roasted Tomato Vinaigrette",
  "Blueberry Compote",
  "Grilled Flank Steak Marinade",
  "Chimichurri",
  "Saltine Crackers",
  "Shredded Iceberg Lettuce",
  "Sour Cream",
  "Guacamole",
  "Flour Tortilla",
];

test("keeps real dishes", () => {
  for (const name of KEEP) assert.equal(isCondiment(name), false, name);
});

test("drops condiments and toppings", () => {
  for (const name of DROP) assert.equal(isCondiment(name), true, name);
});

test("normalizes names without merging different dishes", () => {
  assert.equal(normalizeName("Char-Grilled Chicken Thighs"), normalizeName("Char Grilled Chicken Thighs"));
  assert.equal(normalizeName("Roll Sub 7 IN"), "roll sub");
  assert.notEqual(normalizeName("Halal Turkey Bacon"), normalizeName("Turkey Bacon"));
});

test("Blue Jay Bar is build-your-own only at breakfast", () => {
  assert.equal(isComposite("Blue Jay Bar", "breakfast"), true);
  assert.equal(isComposite("Blue Jay Bar", "lunch"), false);
  assert.equal(isComposite("Salad Bar", "dinner"), true);
  assert.equal(isComposite("Classics", "lunch"), false);
});

test("dishFamily finds the shared main ingredient", () => {
  assert.equal(dishFamily("Jerk Chicken"), "chicken");
  assert.equal(dishFamily("Halal Chicken Sausage"), "chicken");
  assert.equal(dishFamily("Baked Salmon"), "fish");
  assert.equal(dishFamily("Philly Steak"), "beef");
  assert.equal(dishFamily("Chickpea Curry"), null);
  for (const burger of ["Turkey Burger", "Veggie Burger", "Hamburger", "Cheeseburger", "Beyond Burger", "Grilled Chicken Burger"]) {
    assert.equal(dishFamily(burger), "burger", burger);
  }
  assert.equal(dishFamily("Hamburger Bun"), null);
});
