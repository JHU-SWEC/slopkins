import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportContent } from "./report";

const USER = "a0000000-0000-4000-8000-00000000000a";
const PROFILE = { kind: "profile", id: "b0000000-0000-4000-8000-00000000000b" } as const;

/** A client whose report_content answers with `error`, counting calls. */
function fakeClient(error: { code: string; message: string } | null) {
  const calls: unknown[] = [];
  const supabase = {
    rpc: async (fn: string, args: unknown) => {
      calls.push([fn, args]);
      return { data: error ? null : [{ report_id: 1, is_new: false }], error };
    },
  } as unknown as SupabaseClient;
  return { supabase, calls };
}

test("details Postgres can't store are a bad request, not a failed save", async () => {
  for (const details of ["spam\u0000", "half an emoji \ud83d"]) {
    const { supabase, calls } = fakeClient({ code: "22P05", message: "unsupported Unicode escape sequence" });
    const failure = await reportContent({ supabase, userId: USER }, PROFILE, "spam", details);
    assert.equal(failure?.code, "bad_request", JSON.stringify(details));
    assert.equal(calls.length, 0, "never sent");
  }
});

test("a login the database refuses asks to log in again", async () => {
  for (const code of ["42501", "PGRST301", "PGRST303"]) {
    const { supabase } = fakeClient({ code, message: "JWT expired" });
    assert.equal((await reportContent({ supabase, userId: USER }, PROFILE, "spam", ""))?.code, "unauthorized", code);
  }
});

test("the database's own messages still come through", async () => {
  const limit = fakeClient({ code: "54000", message: "You've sent a lot of reports today. Try again tomorrow." });
  assert.deepEqual(await reportContent({ supabase: limit.supabase, userId: USER }, PROFILE, "spam", ""),
    { code: "too_many", error: "You've sent a lot of reports today. Try again tomorrow." });
  const ok = fakeClient(null);
  assert.equal(await reportContent({ supabase: ok.supabase, userId: USER }, PROFILE, "spam", " fine 😀 "), null);
  assert.deepEqual(ok.calls[0], ["report_content", {
    p_reason: "spam", p_details: "fine 😀", p_meal_id: undefined, p_comment_id: undefined, p_profile_id: PROFILE.id,
  }]);
});
