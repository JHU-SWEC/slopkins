// Offensive inputs are built at runtime from the `obscenity` list (through
// textFilterTerms), so no such word is written here, and failure messages
// name only the term's index, never the term.
import assert from "node:assert/strict";
import test from "node:test";
import { nameProblem, textFilterTerms } from "./name-rules";

const NOT_ALLOWED = "That username isn't allowed on Slopkins. Please choose something else.";
const RESERVED = "That username is reserved. Please choose something else.";

const terms = textFilterTerms();
const byMatch = (match: string) => terms.filter((t) => t.match === match).map((t) => t.term);
const blocked = terms.filter((t) => t.match === "word" || t.match === "anywhere");

/** A JavaScript copy of private.has_blocked_term (supabase/migrations/*_text_filter.sql). */
function hasBlockedTerm(raw: string, isName: boolean) {
  if (!raw.trim()) return false;
  let text = raw.toLowerCase();
  for (const allowed of byMatch("allow")) text = text.replaceAll(allowed, " ");
  text = ` ${text.replace(/[^a-z]+/g, " ").trim()} `;
  const letters = text.replaceAll(" ", "");
  return terms.some(({ term, match }) =>
    (match === "word" && text.includes(` ${term} `)) ||
    (match === "anywhere" && text.includes(term)) ||
    (isName && match === "name_exact" && letters === term.replaceAll(" ", "")) ||
    (isName && match === "name_anywhere" && letters.includes(term.replaceAll(" ", ""))));
}

test("ordinary names are fine", () => {
  for (const name of [
    "Kyle Li", "jhu_eater_2029", "cumin_lover", "shiitake fan", "Classy Cook", "document title",
    "Scunthorpe United", "Assorted Snacks", "therapist", "Dickens fan", "cocktail hour", "Analyst",
    "Hannah Montana", "class of 2029", "Zoë Café",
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

test("textFilterTerms: valid format, no duplicates, every mode present", () => {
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
  assert.deepEqual(textFilterTerms(), terms);
});

test("textFilterTerms: allow list and reserved names", () => {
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

test("textFilterTerms: words found inside ordinary words are whole-word only", () => {
  // e.g. the short terms inside "class", "title" and "document".
  for (const text of ["a classic", "title", "document", "Scunthorpe", "assorted", "therapist", "analysis", "cocktail", "shiitake", "cumin rice"]) {
    assert.equal(hasBlockedTerm(text, false), false, text);
  }
});

test("the database filter (as copied here) refuses each blocked term and lets food through", () => {
  blocked.forEach(({ term }, i) => {
    assert.ok(hasBlockedTerm(term, false), `term #${i} alone`);
    assert.ok(hasBlockedTerm(`So, ${term.toUpperCase()}!`, false), `term #${i} in a sentence`);
  });
  for (const text of [
    "Pasta e Fagioli was great", "Cumin-roasted carrots", "Shiitake stir fry", "a Negroni",
    "Arroz negro with squid", "Mole negro enchiladas", "Frijoles negros", "Spotted dick and custard",
    "Assorted cookies", "", "   ",
  ]) {
    assert.equal(hasBlockedTerm(text, false), false, text);
  }
  assert.equal(hasBlockedTerm("admin", false), false);
  assert.equal(hasBlockedTerm("admin", true), true);
  assert.equal(hasBlockedTerm("xx_slopkins_xx", true), true);
  assert.equal(hasBlockedTerm("supportive", true), false);
  assert.equal(hasBlockedTerm("Support", true), true);
});
