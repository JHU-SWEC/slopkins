import assert from "node:assert/strict";
import { test } from "node:test";
import { nameProblem } from "../src/profile/name-rules";

test("ordinary, reserved and placeholder names", () => {
  for (const name of ["janedoe", "cumin_lover", "class_of_2027", "user_5acf5a3af2f7", "Jane Doe"]) {
    assert.equal(nameProblem(name, "username"), null, name);
  }
  for (const name of ["admin", "slopkins_team", "JHU"]) assert.match(nameProblem(name, "display name")!, /reserved/);
});
