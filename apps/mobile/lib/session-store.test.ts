import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionStore, PIECE, type Keychain } from "./session-store";

function fake() {
  const entries = new Map<string, string>();
  let failAfter = Infinity;
  const stuck = new Set<string>();
  const keychain: Keychain = {
    getItemAsync: async (key) => entries.get(key) ?? null,
    setItemAsync: async (key, value) => {
      assert.match(key, /^[A-Za-z0-9._-]+$/); // all expo-secure-store allows
      assert.ok(Buffer.byteLength(value) <= 2048);
      if (failAfter-- <= 0) throw new Error("full");
      entries.set(key, value);
    },
    deleteItemAsync: async (key) => {
      if (stuck.has(key)) throw new Error("locked");
      entries.delete(key);
    },
  };
  let n = 0;
  return { entries, store: createSessionStore(keychain, () => `id${n++}`), failAfter: (writes: number) => (failAfter = writes), stuck };
}

test("a long session comes back whole, and old pieces go", async () => {
  const { store, entries } = fake();
  const long = "é".repeat(100) + "x".repeat(PIECE * 3);
  assert.equal(await store.getItem("s"), null);
  await store.setItem("s", long);
  assert.equal(await store.getItem("s"), long);
  await store.setItem("s", "short");
  assert.equal(await store.getItem("s"), "short");
  assert.equal(entries.size, 2);
  await store.removeItem("s");
  assert.equal(await store.getItem("s"), null);
  assert.equal(entries.size, 0);
});

test("a save cut off halfway keeps the old session", async () => {
  const { store, failAfter } = fake();
  await store.setItem("s", "old");
  failAfter(2);
  await assert.rejects(store.setItem("s", "n".repeat(PIECE * 4)));
  assert.equal(await store.getItem("s"), "old");
});

test("changes run in order", async () => {
  const { store } = fake();
  void store.setItem("s", "a".repeat(PIECE * 2));
  void store.setItem("s", "b");
  void store.removeItem("s");
  void store.setItem("s", "c");
  assert.equal(await store.getItem("s"), "c");
});

test("a missing piece means signed out, not a broken session", async () => {
  const { store, entries } = fake();
  await store.setItem("s", "a".repeat(PIECE * 2));
  entries.delete("s.id0.1");
  assert.equal(await store.getItem("s"), null);
});

test("removing goes on past a Keychain error, so no piece of the login is left", async () => {
  const { store, entries, stuck } = fake();
  await store.setItem("s", "a".repeat(PIECE * 3));
  stuck.add("s");
  await assert.rejects(store.removeItem("s"));
  assert.deepEqual([...entries.keys()], ["s"]);
  assert.equal(await store.getItem("s"), null);

  stuck.clear();
  await store.setItem("t", "a".repeat(PIECE * 3));
  stuck.add("t.id1.0");
  await assert.rejects(store.removeItem("t"));
  assert.deepEqual([...entries.keys()].filter((key) => key.startsWith("t")), ["t.id1.0"]);
});
