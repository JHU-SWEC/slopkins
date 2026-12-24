import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseUsername, suggestUsername } from "@slopkins/core/profile/onboarding";
import { admin, deleteUser, newUser, uniqueName, type TestUser } from "./helpers";

const profileOf = async (user: TestUser) =>
  (await user.db.from("profiles").select("username, display_name").eq("id", user.id).single()).data!;

test("a new account keeps the username it picked and its real name", async () => {
  const user = await newUser();
  try {
    const username = uniqueName("pick");
    const account = { id: user.id, user_metadata: { full_name: "Zelda Quill" } };
    assert.deepEqual(await chooseUsername(user.db, account, ` ${username.toUpperCase()} `, null), { justNamed: true });
    assert.deepEqual(await profileOf(user), { username, display_name: "Zelda Quill" });
    // A second tab finishing later changes nothing.
    assert.deepEqual(await chooseUsername(user.db, account, uniqueName("late"), null), { justNamed: false });
    assert.equal((await profileOf(user)).username, username);
  } finally {
    await deleteUser(user);
  }
});

test("a taken username is refused, and the suggestion moves on without adding a number", async () => {
  // Two words nobody else has, letters only.
  const letters = () => Array.from(crypto.randomUUID().replaceAll("-", "").slice(0, 6), (c) => String.fromCharCode(103 + parseInt(c, 16))).join("");
  const [first, last] = [letters(), letters()];
  const name = { user_metadata: { full_name: `${first} ${last}` } };
  const [one, two] = [await newUser(first + last), await newUser()];
  try {
    assert.equal(await suggestUsername(two.db, { id: two.id, ...name }), `${first}_${last}`);
    assert.deepEqual(await chooseUsername(two.db, { id: two.id }, first + last, null), {
      error: `@${first + last} is taken. Try another username.`,
    });
    assert.match((await profileOf(two)).username, /^user_/);
  } finally {
    await Promise.all([deleteUser(one), deleteUser(two)]);
  }
});

test("a word the database refuses: in the username it's an error, in the account's name it's left out", async () => {
  // Fine by name-rules, refused by the database.
  const term = `zq${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
  await admin.from("blocked_terms").insert({ term });
  const user = await newUser();
  try {
    const account = { id: user.id, user_metadata: { full_name: term } };
    assert.match((await chooseUsername(user.db, account, term, null)).error ?? "", /isn't allowed/);
    const username = uniqueName("ok");
    assert.deepEqual(await chooseUsername(user.db, account, username, null), { justNamed: true });
    assert.deepEqual(await profileOf(user), { username, display_name: username });
  } finally {
    await deleteUser(user);
    await admin.from("blocked_terms").delete().eq("term", term);
  }
});
