import assert from "node:assert/strict";
import test from "node:test";
import type { MenuDish } from "../src/menu-types";
import { MAX_PRESET_DISHES, matchPreset, presetItems, presetName } from "../src/presets/presets";

const dish = (id: number, name: string): MenuDish => ({
  id,
  name,
  station: "Grill",
  calories: null,
  nutrition: {} as MenuDish["nutrition"],
  servingSize: null,
  servingGrams: null,
  tags: [],
  isMain: false,
});

test("presetName tidies spacing and checks length", () => {
  assert.deepEqual(presetName("  Usual   lunch "), { name: "Usual lunch" });
  assert.ok("error" in presetName("   "));
  assert.ok("error" in presetName(42));
  assert.ok("error" in presetName("x".repeat(41)));
  assert.deepEqual(presetName("x".repeat(40)), { name: "x".repeat(40) });
});

test("presetItems keeps each dish once, in plate order", () => {
  assert.deepEqual(presetItems([dish(2, "Rice"), dish(1, " Beans "), dish(2, "Rice")]), [
    { foodId: 2, name: "Rice" },
    { foodId: 1, name: "Beans" },
  ]);
  assert.equal(presetItems([]), null);
  assert.equal(presetItems([dish(1, "   ")]), null);
  assert.equal(presetItems(Array.from({ length: MAX_PRESET_DISHES + 1 }, (_, i) => dish(i + 1, `Dish ${i}`))), null);
});

test("matchPreset finds dishes by id, then by name, and names the rest", () => {
  const menu = [dish(10, "Char-Grilled Chicken Thighs"), dish(11, "White Rice"), dish(12, "Broccoli")];
  const { found, missing } = matchPreset(
    [
      { foodId: 11, name: "White Rice" }, // same id
      { foodId: 999, name: "Char Grilled Chicken Thighs" }, // new id and spelling
      { foodId: 998, name: "Mac & Cheese" }, // not on this menu
    ],
    menu,
  );
  assert.deepEqual(found.map((d) => d.id), [11, 10]);
  assert.deepEqual(missing, ["Mac & Cheese"]);
});

test("matchPreset doesn't add the same menu dish twice", () => {
  const menu = [dish(10, "Rice")];
  const { found, missing } = matchPreset([{ foodId: 10, name: "Rice" }, { foodId: 5, name: "rice" }], menu);
  assert.deepEqual(found.map((d) => d.id), [10]);
  assert.deepEqual(missing, []);
});
