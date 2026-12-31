import assert from "node:assert/strict";
import { test } from "node:test";
import { dishNameKey, dishNamePattern } from "../src/dining/dish-names";

test("dishNameKey treats respellings of a dish as one", () => {
  const key = dishNameKey("Char-Grilled Chicken Thighs");
  assert.equal(key, "char grilled chicken thighs");
  assert.equal(dishNameKey("Char Grilled Chicken Thighs"), key);
  assert.equal(dishNameKey("  char grilled  CHICKEN thighs "), key);
  // Same rule as SQL's dish_name_key, which can't fold accents.
  assert.equal(dishNameKey("Jalapeño Poppers"), "jalape o poppers");
  assert.equal(dishNameKey("Mac & Cheese"), "mac cheese");
  assert.notEqual(dishNameKey("Grilled Chicken"), dishNameKey("Grilled Chicken Thighs"));
});

test("dishNamePattern matches every spelling, with nothing PostgREST reads as special", () => {
  assert.equal(dishNamePattern("Char-Grilled Chicken Thighs"), "Char%Grilled%Chicken%Thighs");
  assert.equal(dishNamePattern("Jalapeño Poppers"), "Jalape%o%Poppers");
  assert.equal(dishNamePattern("Fish_Tacos (Baja), Spicy"), "Fish%Tacos%Baja%Spicy");
  assert.equal(dishNamePattern("¡!"), null);
});
