import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { todayISO } from "@slopkins/core/dates";
import { admin, api, deleteUser, madeToken, newUser, uniqueName, type TestUser } from "./helpers";
import { seedMenus, testDish } from "./menus";

const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
/** What's inside the user's current login token. */
const claimsOf = async (user: TestUser) => (await user.db.auth.getClaims()).data!.claims;
let other: TestUser;
before(async () => {
  await seedMenus();
  other = await newUser(uniqueName());
});
after(() => deleteUser(other));

const upload = async (user: TestUser, bucket: string, path: string) => {
  const { error } = await user.db.storage.from(bucket).upload(path, JPEG);
  assert.equal(error, null);
};
const files = async (bucket: string, folder: string) => (await admin.storage.from(bucket).list(folder)).data!.map((file) => file.name);
const remove = (user?: TestUser, body?: object) => api("/account", { method: "DELETE", user, body: body && JSON.stringify(body) });

async function logMeal(user: TestUser, photoPath?: string) {
  const { body } = await api("/meals", {
    method: "POST", user,
    body: JSON.stringify({
      clientId: crypto.randomUUID(), hallSlug: "ffc", menuTypeSlug: "hopkins-cafe-lunch", serviceDate: todayISO(),
      foodIds: [testDish(0, 1, 0).id], sentiment: "liked", above: null, below: null, photoPath,
    }),
  });
  assert.ok(body.mealId, JSON.stringify(body));
  return body.mealId as number;
}

test("deletes the account, its photos and its posts; keeps the reports it sent and the ones about it", async () => {
  const me = await newUser(uniqueName());
  const photo = `${me.id}/1766500000000.jpg`;
  await upload(me, "meal-photos", photo);
  await upload(me, "meal-photos", `${me.id}/extra/1.jpg`);
  await upload(me, "avatars", `${me.id}/a.jpg`);
  const mealId = await logMeal(me, photo);
  const theirs = await logMeal(other);
  await me.db.rpc("add_comment", { p_meal_id: theirs, p_body: "yum" });
  await me.db.from("follows").insert({ follower_id: me.id, followee_id: other.id });
  await me.db.rpc("report_content", { p_reason: "spam", p_meal_id: theirs });
  await other.db.rpc("report_content", { p_reason: "spam", p_meal_id: mealId });
  await me.db.rpc("send_feedback", { p_body: `bye ${me.id}` });

  const done = await remove(me);
  assert.equal(done.status, 200, JSON.stringify(done.body));

  assert.equal((await admin.auth.admin.getUserById(me.id)).data.user, null);
  assert.equal((await admin.from("profiles").select("id").eq("id", me.id)).data!.length, 0);
  assert.equal((await admin.from("meals").select("id").eq("id", mealId)).data!.length, 0);
  assert.equal((await admin.from("meal_comments").select("id").eq("meal_id", theirs)).data!.length, 0);
  assert.deepEqual(await files("meal-photos", me.id), []);
  assert.deepEqual(await files("avatars", me.id), []);
  assert.deepEqual((await admin.from("content_reports").select("reporter_id").eq("meal_id", theirs)).data, [{ reporter_id: null }]);
  assert.equal((await admin.from("content_reports").select("id").eq("meal_id", mealId)).data!.length, 0);
  assert.deepEqual((await admin.from("content_reports").select("reporter_id, reported_kind").eq("reported_user_id", me.id)).data,
    [{ reporter_id: other.id, reported_kind: "meal" }]);
  assert.deepEqual((await admin.from("feedback").select("user_id").eq("body", `bye ${me.id}`)).data, [{ user_id: null }]);

  // The old token can't write, or delete again.
  assert.ok((await me.db.rpc("add_comment", { p_meal_id: theirs, p_body: "still here" })).error);
  assert.equal((await remove(me)).status, 401);
});

test("needs a login, a live account and a recent sign-in", async () => {
  assert.equal((await remove()).status, 401);
  const me = await newUser(uniqueName());
  try {
    // The same session, but signed in 11 minutes ago and refreshed just now.
    const claims = await claimsOf(me);
    const old = Math.floor(Date.now() / 1000) - 11 * 60;
    const stale = { ...me, token: madeToken({ ...claims, amr: [{ method: "password", timestamp: old }] }) };
    const reply = await remove(stale);
    assert.equal(reply.status, 403, JSON.stringify(reply.body));
    assert.equal(reply.body.error.code, "sign_in_again");

    // Signed out: the token still passes its own check for up to an hour.
    await me.db.auth.signOut({ scope: "global" });
    assert.equal((await api("/activity/favorites", { user: me })).status, 200);
    assert.equal((await remove(me)).status, 401);
    assert.ok((await admin.auth.admin.getUserById(me.id)).data.user);
  } finally {
    await deleteUser(me);
  }
});

test("refreshing a token keeps the time of the sign-in", async () => {
  const me = await newUser(uniqueName());
  try {
    const before = await claimsOf(me);
    await new Promise((resolve) => setTimeout(resolve, 2100));
    await me.db.auth.refreshSession();
    const refreshed = await claimsOf(me);
    assert.ok(refreshed.iat > before.iat);
    assert.deepEqual(refreshed.amr, before.amr);
  } finally {
    await deleteUser(me);
  }
});
