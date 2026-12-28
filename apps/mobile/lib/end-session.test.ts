// Signing out offline with an expired login, against the real supabase-js.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { endSession, type SessionStorage } from "./end-session";

const KEY = "slopkins-session";

function offlineWithExpiredLogin() {
  const saved = new Map<string, string>();
  const storage: SessionStorage & { setItem(key: string, value: string): Promise<void> } = {
    getItem: async (key) => saved.get(key) ?? null,
    setItem: async (key, value) => void saved.set(key, value),
    removeItem: async (key) => void saved.delete(key),
  };
  saved.set(KEY, JSON.stringify({
    access_token: "header.payload.signature",
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) - 3600,
    user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" },
  }));
  saved.set(`${KEY}-code-verifier`, "verifier");
  const events: string[] = [];
  const client = createClient("https://abcdefghijklmnop.supabase.co", "sb_publishable_test", {
    auth: { storage, storageKey: KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: "pkce" },
    global: { fetch: async () => { throw new TypeError("Network request failed"); } },
  });
  client.auth.onAuthStateChange((event) => void events.push(event));
  return { client, saved, storage, events };
}

/** Runs `work` with auth-js's waits between refresh tries skipped. */
async function quickly<T>(work: () => Promise<T>): Promise<T> {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  // auth-js logs each failed refresh.
  const quiet = [mock.method(console, "error", () => {}), mock.method(console, "warn", () => {}), mock.method(console, "log", () => {})];
  try {
    let done = false;
    const result = work().finally(() => (done = true));
    while (!done) {
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(1000);
    }
    return await result;
  } finally {
    for (const muted of quiet) muted.mock.restore();
    mock.timers.reset();
  }
}

test("supabase-js alone keeps an expired login when signing out offline", async () => {
  const { client, saved, events } = offlineWithExpiredLogin();
  const { error } = await quickly(() => client.auth.signOut({ scope: "local" }));
  assert.equal(error?.name, "AuthRetryableFetchError");
  // If this fails, auth-js has fixed it and endSession's second step never runs.
  assert.ok(saved.has(KEY));
  assert.ok(!events.includes("SIGNED_OUT"));
});

test("endSession removes it anyway, and the app hears SIGNED_OUT", async () => {
  const { client, saved, storage, events } = offlineWithExpiredLogin();
  await quickly(() => endSession(client.auth, storage, KEY));
  assert.deepEqual([...saved.keys()], []);
  assert.ok(events.includes("SIGNED_OUT"));
  const { data } = await quickly(() => client.auth.getSession());
  assert.equal(data.session, null);
});

test("endSession leaves a sign-out that worked alone, and survives one that throws", async () => {
  const saved = new Map([["other", "x"]]);
  const storage: SessionStorage = { getItem: async (key) => saved.get(key) ?? null, removeItem: async (key) => void saved.delete(key) };
  let calls = 0;
  await endSession({ signOut: async () => void calls++ }, storage, KEY);
  assert.equal(calls, 1);
  assert.deepEqual([...saved.keys()], ["other"]);

  saved.set(KEY, "{}");
  await endSession({ signOut: () => Promise.reject(new Error("boom")) }, storage, KEY);
  assert.deepEqual([...saved.keys()], ["other"]);
});
