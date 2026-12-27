// Offensive names are built at runtime from the `obscenity` list, so no such
// word is written here, and failure messages give a term's index, never the term.
// The database's own check is tested in supabase/tests/text_filter.test.sql.
import assert from "node:assert/strict";
import test from "node:test";
import { nameProblem } from "../src/profile/name-rules";
import { blockedTerms } from "../src/safety/blocked-terms";

const NOT_ALLOWED = "That username isn't allowed on Slopkins. Please choose something else.";
const RESERVED = "That username is reserved. Please choose something else.";

const terms = blockedTerms();
const byMatch = (match: string) => terms.filter((t) => t.match === match).map((t) => t.term);
const blocked = terms.filter((t) => t.match === "word" || t.match === "anywhere");

test("ordinary names are fine", () => {
  for (const name of [
    "Kyle Li", "jhu_eater_2029", "cumin_lover", "shiitake fan", "Classy Cook", "document title",
    "Scunthorpe United", "Assorted Snacks", "therapist", "Dickens fan", "cocktail hour", "Analyst",
    "Hannah Montana", "class of 2029", "Zoë Café", "janedoe",
  ]) {
    assert.equal(nameProblem(name, "username"), null, name);
  }
});

test("blank names and placeholder usernames are fine", () => {
  assert.equal(nameProblem("", "username"), null);
  assert.equal(nameProblem("   ", "display name"), null);
  assert.equal(nameProblem("user_5acf5a3af2f7", "username"), null);
});

test("names that pass for staff are reserved", () => {
  for (const name of ["admin", "Admin", "ADMIN", "support", "j.h.u", "Johns Hopkins", "staff", "null", "xxSlopkinsxx", "the_official_one", "SuperModerator1"]) {
    assert.equal(nameProblem(name, "username"), RESERVED, name);
  }
  assert.equal(nameProblem("support", "display name"), "That display name is reserved. Please choose something else.");
  // Only exact, not inside other words.
  assert.equal(nameProblem("supportive", "username"), null);
  assert.equal(nameProblem("helpful", "username"), null);
});

test("every blocked term is refused as a name, alone and in disguise", () => {
  assert.ok(blocked.length > 20);
  blocked.forEach(({ term, match }, i) => {
    const letters = term.replaceAll(" ", "");
    assert.equal(nameProblem(term, "username"), NOT_ALLOWED, `term #${i} alone`);
    assert.equal(nameProblem(term.toUpperCase().replaceAll(" ", "_"), "username"), NOT_ALLOWED, `term #${i} upper_snake`);
    assert.equal(nameProblem(`the ${term} 99`, "username"), NOT_ALLOWED, `term #${i} in a phrase`);
    assert.equal(nameProblem(letters.split("").join("."), "username"), NOT_ALLOWED, `term #${i} dotted`);
    if (match === "anywhere") {
      assert.equal(nameProblem(`xx${letters}99`, "username"), NOT_ALLOWED, `term #${i} glued`);
      const swapped = letters.replace(/o/g, "0").replace(/i/g, "1").replace(/e/g, "3").replace(/a/g, "4").replace(/s/g, "$");
      assert.equal(nameProblem(swapped, "username"), NOT_ALLOWED, `term #${i} lookalikes`);
    }
  });
});

test("the refusal message never repeats the name", () => {
  blocked.forEach(({ term }, i) => {
    const message = nameProblem(term, "display name") ?? "";
    assert.ok(!message.toLowerCase().includes(term), `term #${i}`);
  });
});

test("blockedTerms: valid format, no duplicates, every mode present", () => {
  const format = /^[a-z]+( [a-z]+)*$/;
  terms.forEach(({ term }, i) => assert.ok(format.test(term), `term #${i} has a bad format`));
  const seen = new Set<string>();
  terms.forEach(({ term }, i) => {
    assert.ok(!seen.has(term), `term #${i} appears twice`);
    seen.add(term);
  });
  for (const match of ["word", "anywhere", "name_exact", "name_anywhere", "allow"]) {
    assert.ok(byMatch(match).length > 0, match);
  }
  // Calling it twice gives the same list (it only reads the dataset).
  assert.deepEqual(blockedTerms(), terms);
});

test("blockedTerms: allow list and reserved names", () => {
  const allow = byMatch("allow");
  for (const word of ["fagioli", "cumin", "shiitake", "scunthorpe", "negroni", "spotted dick"]) {
    assert.ok(allow.includes(word), word);
  }
  assert.deepEqual(byMatch("name_anywhere").sort(), ["admin", "moderator", "official", "slopkins"]);
  const exact = byMatch("name_exact");
  for (const word of ["support", "staff", "jhu", "johnshopkins"]) assert.ok(exact.includes(word), word);
  // Covered by name_anywhere, so not listed again.
  assert.ok(!exact.includes("admin"));
});
