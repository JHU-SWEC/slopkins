import assert from "node:assert/strict";
import { test } from "node:test";
import { usernameIdeas } from "../src/profile/onboarding";
import { usernameProblem } from "../src/profile/name-rules";

const ideas = (full_name?: string, email?: string) => usernameIdeas({ id: "x", email, user_metadata: { full_name } });

test("username ideas come from the name, without numbers", () => {
  assert.deepEqual(ideas("Jane Doe"), ["janedoe", "jane_doe", "jdoe", "janed", "doejane", "doe_jane"]);
  assert.equal(ideas("José Ñandú")[0], "josenandu");
  assert.equal(ideas("Jane Doe 2027")[0], "janedoe");
  // Too long together: first and last still fit.
  assert.equal(ideas("Maximilian Alexandra Rodriguez")[0], "maximilianrodriguez");
  for (const idea of ideas("Bartholomew Featherstonehaugh")) assert.equal(usernameProblem(idea), null);
});

test("the email is used only when the name gives nothing, and never an Apple relay", () => {
  assert.equal(ideas("李明", "amy.yang7@example.com")[0], "amyyang");
  assert.equal(ideas("Jane Doe", "someone@example.com")[0], "janedoe");
  assert.deepEqual(ideas(undefined, "x7k2m9qwpz@privaterelay.appleid.com"), []);
  assert.deepEqual(ideas(undefined, "a1@example.com"), []);
});
