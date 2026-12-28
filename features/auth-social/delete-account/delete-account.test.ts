import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@slopkins/core/database.types";
import { removeAccountFiles } from "./delete-account";

const ME = "a0000000-0000-4000-8000-00000000000a";

/** Stands in for Supabase Storage, with account_files's rule (supabase/tests/account_files.test.sql). */
function fakeStorage(files: Record<string, string[]>, { removeAtMost = Infinity } = {}) {
  const buckets = new Map(Object.entries(files).map(([bucket, names]) => [bucket, new Set(names)]));
  let calls = 0;
  const spend = () => {
    if (++calls > 500) throw new Error("too many calls");
  };
  const admin = {
    rpc: async (fn: string, { p_user, p_limit }: { p_user: string; p_limit: number }) => {
      spend();
      assert.equal(fn, "account_files");
      const rows = ["avatars", "meal-photos"].flatMap((bucket) =>
        [...(buckets.get(bucket) ?? [])].filter((name) => name.split("/")[0] === p_user).map((name) => ({ bucket_id: bucket, name })));
      return { data: rows.slice(0, p_limit), error: null };
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (names: string[]) => {
          spend();
          const set = buckets.get(bucket) ?? new Set();
          const removed = names.filter((name) => set.has(name)).slice(0, removeAtMost);
          for (const name of removed) set.delete(name);
          return { data: removed.map((name) => ({ name })), error: null };
        },
      }),
    },
  } as unknown as SupabaseClient<Database>;
  return { admin, left: () => [...buckets.values()].flatMap((set) => [...set]) };
}

test("removes every file in the account's folders, odd keys too, and nobody else's", async () => {
  const theirs = ["b0000000-0000-4000-8000-00000000000b/1.jpg", `${ME}x/1.jpg`];
  const storage = fakeStorage({
    "meal-photos": [`${ME}/1.jpg`, `${ME}//2.jpg`, `${ME}/./3.jpg`, `${ME}/../4.jpg`, `${ME}/a/b/5.jpg`, ...theirs],
    avatars: [`${ME}/me.png`, `${ME}//me.png`],
    "plate-scan-models": [`${ME}/model.bin`],
  });
  assert.equal(await removeAccountFiles(storage.admin, ME), 7);
  assert.deepEqual(storage.left().sort(), [...theirs, `${ME}/model.bin`].sort());
});

test("keeps going after a partial remove, and fails if nothing comes off", async () => {
  const many = Array.from({ length: 30 }, (_, i) => `${ME}/${i}.jpg`);
  const partial = fakeStorage({ "meal-photos": many }, { removeAtMost: 7 });
  assert.equal(await removeAccountFiles(partial.admin, ME, { batch: 10 }), 30);
  assert.deepEqual(partial.left(), []);

  const stuck = fakeStorage({ "meal-photos": many }, { removeAtMost: 0 });
  await assert.rejects(removeAccountFiles(stuck.admin, ME), /deleted none/);
});
