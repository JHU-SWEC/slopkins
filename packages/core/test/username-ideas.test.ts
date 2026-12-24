import assert from "node:assert/strict";
import { test } from "node:test";
import { usernameIdeas } from "../src/profile/onboarding";
import { USERNAME_PATTERN } from "../src/profile/shared";

test("username ideas come from the name, without numbers", () => {
  assert.deepEqual(usernameIdeas("Jane Doe"), ["janedoe", "jane_doe", "jdoe", "janed", "doejane", "doe_jane"]);
  assert.equal(usernameIdeas("José Ñandú")[0], "josenandu");
  assert.equal(usernameIdeas("Jane Doe 2027")[0], "janedoe");
  // Too long together: first and last still fit.
  assert.equal(usernameIdeas("Maximilian Alexandra Rodriguez")[0], "maximilianrodriguez");
  for (const idea of usernameIdeas("Bartholomew Featherstonehaugh")) assert.match(idea, USERNAME_PATTERN);
});

test("the email is used only when the name gives nothing, and never an Apple relay", () => {
  assert.equal(usernameIdeas("李明", "amy.yang7@example.com")[0], "amyyang");
  assert.equal(usernameIdeas("Jane Doe", "someone@example.com")[0], "janedoe");
  assert.deepEqual(usernameIdeas("", "x7k2m9qwpz@privaterelay.appleid.com"), ["diner"]);
  assert.deepEqual(usernameIdeas("", "a1@example.com"), ["diner"]);
});
