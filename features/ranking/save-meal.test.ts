import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getHall } from "@slopkins/core/halls";
import { logAndRankMeal, type SaveMealInput } from "./save-meal";

const USER = "a0000000-0000-4000-8000-00000000000a";
const CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const ffc = getHall("ffc")!;
const meal: SaveMealInput = {
  hallSlug: ffc.slug, menuTypeSlug: ffc.menus[0].menuTypeSlug, foodIds: [1], sentiment: "liked",
  place: { above: null, below: null }, clientId: CLIENT_ID,
};

/** A client that answers my_meal_by_client_id with `saved`, and an empty list of plates. */
function fakeClient(saved: { meal_id: number; deleted: boolean }[]) {
  const rpcs: string[] = [];
  const empty = { select: () => empty, eq: () => empty, order: async () => ({ data: [], error: null }) };
  const supabase = {
    rpc: async (fn: string) => {
      rpcs.push(fn);
      return fn === "my_meal_by_client_id" ? { data: saved, error: null } : { data: null, error: { code: "XX000", message: "unexpected" } };
    },
    from: () => empty,
  } as unknown as SupabaseClient;
  return { supabase, rpcs };
}

test("text Postgres can't store is a bad request, before anything is saved", async () => {
  for (const bad of [{ caption: "yum\u0000" }, { customTitle: "half \ud83d" }]) {
    const { supabase, rpcs } = fakeClient([]);
    const result = await logAndRankMeal({ supabase, userId: USER }, { ...meal, ...bad });
    assert.equal("code" in result && result.code, "bad_request", JSON.stringify(bad));
    assert.deepEqual(rpcs, []);
  }
});

test("a retry the day check would refuse gets the meal the first try saved", async () => {
  const old = { ...meal, serviceDate: "2026-01-05" };
  const saved = fakeClient([{ meal_id: 7, deleted: false }]);
  assert.deepEqual(await logAndRankMeal({ supabase: saved.supabase, userId: USER }, old), { mealId: 7, list: [] });
  assert.deepEqual(saved.rpcs, ["my_meal_by_client_id"]);

  const deleted = fakeClient([{ meal_id: 7, deleted: true }]);
  const result = await logAndRankMeal({ supabase: deleted.supabase, userId: USER }, old);
  assert.equal("code" in result && result.code, "already_saved");

  // Never saved: the day really is too far back.
  const fresh = fakeClient([]);
  const refused = await logAndRankMeal({ supabase: fresh.supabase, userId: USER }, old);
  assert.equal("code" in refused && refused.code, "bad_request");
});
