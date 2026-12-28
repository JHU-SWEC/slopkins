import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { todayISO } from "@slopkins/core/dates";
import { admin, api, deleteUser, newUser, uniqueName, type TestUser } from "./helpers";
import { seedMenus, testDish } from "./menus";

let [reporter, author]: TestUser[] = [];
before(async () => {
  await seedMenus();
  [reporter, author] = await Promise.all([newUser(uniqueName()), newUser(uniqueName())]);
});
after(() => Promise.all([deleteUser(reporter), deleteUser(author)]));

const post = (path: string, body: unknown, user?: TestUser) => api(path, { method: "POST", user, body: JSON.stringify(body) });

test("a report is saved once, as the person who sent it", async () => {
  const report = { target: { kind: "profile", id: author.id }, reason: "spam", details: " ads " };
  assert.equal((await post("/reports", report)).status, 401);
  for (let i = 0; i < 2; i++) assert.equal((await post("/reports", report, reporter)).status, 201);
  const { data } = await admin.from("content_reports").select("reporter_id, reason, details").eq("profile_id", author.id);
  assert.deepEqual(data, [{ reporter_id: reporter.id, reason: "spam", details: "ads" }]);
});

test("bad reports are refused", async () => {
  const good = { target: { kind: "profile", id: author.id }, reason: "spam" };
  const cases: [unknown, number][] = [
    [[], 400],
    [{ ...good, target: null }, 400],
    [{ ...good, reason: "meh" }, 400],
    [{ ...good, details: 5 }, 400],
    [{ ...good, details: "x".repeat(501) }, 400],
    [{ ...good, details: "a\u0000b" }, 400],
    [{ ...good, details: "half an emoji \ud83d" }, 400],
    [{ ...good, details: "x".repeat(9000) }, 413],
    [{ ...good, target: { kind: "profile", id: "me" } }, 404],
    [{ ...good, target: { kind: "planet", id: 3 } }, 404],
    [{ ...good, target: { kind: "post", id: 99999999 } }, 400],
    [{ ...good, target: { kind: "profile", id: reporter.id } }, 400],
  ];
  for (const [body, status] of cases) assert.equal((await post("/reports", body, reporter)).status, status, JSON.stringify(body));
});

test("raw meat: only today's dishes, once per person, and you can take it back", async () => {
  const dish = testDish(0, 1, 1);
  const report = { hallSlug: "ffc", menuTypeSlug: "hopkins-cafe-lunch", foodId: dish.id };
  assert.equal((await post("/raw-meat-reports", report)).status, 401);
  for (let i = 0; i < 2; i++) assert.equal((await post("/raw-meat-reports", report, reporter)).status, 201);
  const mine = () => reporter.db.from("raw_meat_reports").select("dish_name, served_on").eq("user_id", reporter.id);
  assert.deepEqual((await mine()).data, [{ dish_name: dish.name, served_on: todayISO() }]);
  assert.equal((await post("/raw-meat-reports", { ...report, foodId: 5 }, reporter)).body.error.code, "not_on_menu");
  assert.equal((await post("/raw-meat-reports", { ...report, hallSlug: "x" }, reporter)).status, 404);
  assert.equal((await post("/raw-meat-reports", { ...report, foodId: "5" }, reporter)).status, 400);
  assert.equal((await reporter.db.from("raw_meat_reports").delete().eq("user_id", reporter.id)).error, null);
  assert.deepEqual((await mine()).data, []);
});
