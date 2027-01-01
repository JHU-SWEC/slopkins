import assert from "node:assert/strict";
import test from "node:test";
import { withAdded, type MealDraft } from "./draft";

const draft = (changes: Partial<MealDraft> = {}): MealDraft => ({
  hallSlug: "ffc", menuTypeSlug: "hopkins-cafe-lunch", meal: "lunch", serviceDate: "2026-12-09",
  foodIds: [1], dishNames: ["Butter Chicken"], photoPath: null, caption: "", createdAt: "2026-12-09T18:00:00Z", ...changes,
});
const friend = { id: "a", username: "sam", display_name: "Sam" } as NonNullable<MealDraft["tagged"]>[number];
const added = { caption: "so good", customTitle: "Lunch of the year", tagged: [friend], photoPath: "me/1.jpg" };

test("a plate sent again with another dish keeps what was added on /rank", () => {
  const again = withAdded(draft({ foodIds: [1, 2], createdAt: "later" }), draft(added), null);
  assert.deepEqual(again, draft({ ...added, foodIds: [1, 2], createdAt: "later" }));
});

test("another hall, day or meal starts clean", () => {
  for (const other of [{ hallSlug: "nolans" as const }, { serviceDate: "2026-12-08" }, { meal: "dinner" as const }]) {
    assert.deepEqual(withAdded(draft(other), draft(added), null), draft(other));
  }
  assert.deepEqual(withAdded(draft(), null, null), draft());
});

test("the menu's photo wins only if it's a new one", () => {
  const scan = "me/scan.jpg";
  // Removed on /rank, and the menu still holds it.
  assert.equal(withAdded(draft({ photoPath: scan }), draft({ photoPath: null }), scan).photoPath, null);
  // Changed on /rank.
  assert.equal(withAdded(draft({ photoPath: scan }), draft({ photoPath: "me/2.jpg" }), scan).photoPath, "me/2.jpg");
  // Scanned again since.
  assert.equal(withAdded(draft({ photoPath: "me/new.jpg" }), draft({ photoPath: scan }), scan).photoPath, "me/new.jpg");
});
