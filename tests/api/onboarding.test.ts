import assert from "node:assert/strict";
import { test } from "node:test";
import { giveDefaultUsername } from "@slopkins/core/profile/onboarding";
import { admin, deleteUser, newUser } from "./helpers";

test("a name the database refuses falls back to diner instead of hiding the account", async () => {
  // Fine by name-rules, refused by the database.
  const term = `zq${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
  await admin.from("blocked_terms").insert({ term });
  const user = await newUser();
  try {
    const result = await giveDefaultUsername(user.db, { id: user.id, user_metadata: { full_name: term } }, null);
    assert.deepEqual(result, { named: true, justNamed: true });
    const { data } = await user.db.from("profiles").select("username, display_name").eq("id", user.id).single();
    assert.match(data!.username, /^diner\d*$/);
    assert.equal(data!.display_name, "diner");
  } finally {
    await deleteUser(user);
    await admin.from("blocked_terms").delete().eq("term", term);
  }
});

test("an ordinary name is used as is", async () => {
  const user = await newUser();
  try {
    const result = await giveDefaultUsername(user.db, { id: user.id, user_metadata: { full_name: "Zelda Quill" } }, null);
    assert.equal(result.justNamed, true);
    const { data } = await user.db.from("profiles").select("username, display_name").eq("id", user.id).single();
    assert.match(data!.username, /^zeldaquill\d*$/);
    assert.equal(data!.display_name, "Zelda Quill");
  } finally {
    await deleteUser(user);
  }
});

test("an Apple relay address never becomes a username", async () => {
  const user = await newUser();
  try {
    const email = "x7k2m9qwpz@privaterelay.appleid.com";
    const result = await giveDefaultUsername(user.db, { id: user.id, email }, null);
    assert.deepEqual(result, { named: true, justNamed: true });
    const { data } = await user.db.from("profiles").select("username").eq("id", user.id).single();
    assert.match(data!.username, /^diner\d*$/);
  } finally {
    await deleteUser(user);
  }
});

test("the name Apple sent the app is used", async () => {
  const user = await newUser();
  try {
    await giveDefaultUsername(user.db, { id: user.id, email: "a@privaterelay.appleid.com", user_metadata: { full_name: "Quentin Vale" } }, null);
    const { data } = await user.db.from("profiles").select("username, display_name").eq("id", user.id).single();
    assert.match(data!.username, /^quentinvale\d*$/);
    assert.equal(data!.display_name, "Quentin Vale");
  } finally {
    await deleteUser(user);
  }
});
