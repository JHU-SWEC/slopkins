import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import { giveDefaultUsername } from "../src/profile/onboarding";
import { nameProblem } from "../src/profile/name-rules";
import { saveProfile } from "../src/profile/writes";

/** A client where every name is free; remembers what complete_profile_onboarding was sent. */
function fakeClient() {
  const sent: { p_username: string; p_display_name: string }[] = [];
  const query = { select: () => query, or: async () => ({ data: [], error: null }) };
  const supabase = {
    from: () => query,
    rpc: async (_fn: string, args: { p_username: string; p_display_name: string }) => {
      sent.push(args);
      return { data: true, error: null };
    },
  } as unknown as SupabaseClient<Database>;
  return { supabase, sent };
}

async function nameFor(fullName: string, email = "someone@example.com") {
  const { supabase, sent } = fakeClient();
  await giveDefaultUsername(supabase, { id: "u", email, user_metadata: { full_name: fullName } }, null);
  return sent[0];
}

test("a long name is cut by character, never through an emoji", async () => {
  const { p_display_name } = await nameFor("Jane " + "a".repeat(44) + "😀😀");
  assert.equal(Array.from(p_display_name).length, 50);
  assert.ok(p_display_name.endsWith("😀"), "the whole emoji");
  assert.doesNotMatch(p_display_name, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
});

test("a name of only invisible characters is no name", async () => {
  const sent = await nameFor("\u200b\u200d\u2060\ufeff", "amy.yang@example.com");
  assert.deepEqual(sent, { p_username: "amyyang", p_display_name: "amyyang", p_referral_code: null });
});

test("invisible characters are left out of the name", async () => {
  assert.equal((await nameFor("Ja\u200bne\u202e Doe")).p_display_name, "Jane Doe");
});

test("an email address in the name field isn't used as a name", async () => {
  for (const name of ["x7k2m9qwpz@privaterelay.appleid.com", " jane.doe@example.com "]) {
    const sent = await nameFor(name, "x7k2m9qwpz@privaterelay.appleid.com");
    assert.deepEqual(sent, { p_username: "diner", p_display_name: "diner", p_referral_code: null }, name);
  }
});

test("nameProblem reads a name as it shows on screen", () => {
  // U+202E shows "nimda" as "admin".
  for (const name of ["Jane \u202enimda", "\u202elaiciffo", "ad\u200bmin", "sl\u2060opkins"]) {
    assert.match(nameProblem(name, "display name") ?? "", /reserved/, JSON.stringify(name));
  }
  assert.equal(nameProblem("Zoë \u200d Café", "display name"), null);
});

test("Edit profile wants a display name you can see", async () => {
  const supabase = { from: () => { throw new Error("not saved"); } } as unknown as SupabaseClient;
  const result = await saveProfile({ supabase, userId: "u" }, { username: "jane_doe", displayName: "\u200b\u200b", avatarPath: "" });
  assert.equal(result.error, "Add a display name.");
});
