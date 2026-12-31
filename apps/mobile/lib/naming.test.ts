import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { clientAs, tryNaming, type NamingSteps } from "./naming";

function steps(change: Partial<NamingSteps> = {}) {
  const forgot: string[] = [];
  const all: NamingSteps = {
    hasUsername: async () => false,
    name: async () => ({ named: true, justNamed: true }),
    forgetHeld: async () => void forgot.push("held"),
    current: () => true,
    ...change,
  };
  return { all, forgot };
}

test("a new account is named, and the invite and Apple name it used go", async () => {
  const { all, forgot } = steps();
  assert.equal(await tryNaming(all), "just-named");
  assert.deepEqual(forgot, ["held"]);
});

test("an account named already only forgets what's held", async () => {
  let named = 0;
  const { all, forgot } = steps({ hasUsername: async () => true, name: async () => ({ named: !!named++, justNamed: false }) });
  assert.equal(await tryNaming(all), "named");
  assert.equal(named, 0);
  assert.deepEqual(forgot, ["held"]);
});

test("signing out while it's naming leaves the next account's invite and Apple name", async () => {
  let signedIn = true;
  const { all, forgot } = steps({
    name: async () => {
      signedIn = false; // signed out, and maybe someone else in, before the answer came
      return { named: true, justNamed: true };
    },
    current: () => signedIn,
  });
  assert.equal(await tryNaming(all), "just-named");
  assert.deepEqual(forgot, []);
});

test("nothing is forgotten until it works", async () => {
  for (const change of [{ hasUsername: async () => null }, { name: async () => ({ named: false, justNamed: false }) }]) {
    const { all, forgot } = steps(change);
    assert.equal(await tryNaming(all), "waiting");
    assert.deepEqual(forgot, []);
  }
});

test("clientAs always asks as the account it was made for", async () => {
  const sent: (string | null)[] = [];
  const fetched = mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    sent.push(new Headers(init?.headers).get("Authorization"));
    return new Response("true", { headers: { "Content-Type": "application/json" } });
  });
  try {
    const asThem = clientAs("https://abcdefghijklmnop.supabase.co", "sb_publishable_test", "token-of-a");
    await asThem.rpc("complete_profile_onboarding", { p_username: "maya", p_display_name: "Maya", p_referral_code: null });
    await asThem.from("profiles").select("username").eq("id", "a");
  } finally {
    fetched.mock.restore();
  }
  assert.deepEqual(sent, ["Bearer token-of-a", "Bearer token-of-a"]);
});
