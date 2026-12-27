import assert from "node:assert/strict";
import test from "node:test";
import { mealDate, mealTitle, plateName } from "../src/ranking/format";

test("plateName joins dishes with commas and a final &", () => {
  assert.equal(plateName([]), "A plate");
  assert.equal(plateName(["Oatmeal"]), "Oatmeal");
  assert.equal(plateName(["Pizza", "Salad"]), "Pizza & Salad");
  assert.equal(plateName(["Butter Chicken", "Garlic Naan", "Rice"]), "Butter Chicken, Garlic Naan & Rice");
});

test("mealTitle names the hall, the meal, and stalls at the student center", () => {
  assert.equal(mealTitle({ hall_slug: "ffc", meal: "lunch" }), "FFC · Lunch");
  assert.equal(mealTitle({ hall_slug: "ffc", meal: null }), "FFC");
  assert.equal(mealTitle({ hall_slug: null, meal: "dinner" }), "A dining hall · Dinner");
  assert.equal(mealTitle({ hall_slug: "stuce", meal: null, tabs: ["bsc-mos-place"] }), "Mo's Place, Student Center");
  assert.equal(
    mealTitle({ hall_slug: "stuce", meal: null, tabs: ["bsc-lucky-danger", "bsc-connies"] }),
    "Connie's & Lucky Danger, Student Center",
  );
  assert.equal(mealTitle({ hall_slug: "stuce", meal: null, tabs: [] }), "Student Center");
});

test("mealDate is the day in New York", () => {
  assert.equal(mealDate("2026-11-25T03:30:00Z"), "Nov 24");
  assert.equal(mealDate("2026-11-25T05:30:00Z"), "Nov 25");
});
