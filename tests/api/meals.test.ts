import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { addDays, todayISO, weekStart } from "@slopkins/core/dates";
import { sentimentScore } from "@slopkins/core/ranking/score";
import type { ApiSaveMeal } from "@slopkins/core/api/types";
import { admin, api, deleteUser, newUser, uniqueName, type TestUser } from "./helpers";
import { seedMenus, testDish } from "./menus";

const today = todayISO();
const LUNCH = "hopkins-cafe-lunch";
const dish = (index: number) => testDish(0, 1, index);
let user: TestUser;
const others: TestUser[] = [];
before(seedMenus);
before(async () => {
  user = await newUser(uniqueName());
});
afterEach(async () => {
  await Promise.all(others.splice(0).map(deleteUser));
});
after(() => deleteUser(user));

async function someone() {
  const other = await newUser(uniqueName());
  others.push(other);
  return other;
}

const meal = (changes: Partial<ApiSaveMeal> = {}): ApiSaveMeal => ({
  clientId: crypto.randomUUID(), hallSlug: "ffc", menuTypeSlug: LUNCH, serviceDate: today,
  foodIds: [dish(0).id, dish(6).id], sentiment: "liked", above: null, below: null, ...changes,
});
const send = (as: TestUser, body: unknown) => api("/meals", { method: "POST", user: as, body: JSON.stringify(body) });
const save = async (as: TestUser, changes: Partial<ApiSaveMeal> = {}) => {
  const { status, body } = await send(as, meal(changes));
  assert.equal(status, 201, JSON.stringify(body));
  return body.mealId as number;
};
const group = async (as: TestUser, sentiment = "liked") => {
  const { data } = await admin.from("plate_rankings").select("meal_id, score, meals!inner(deleted_at)")
    .eq("user_id", as.id).eq("sentiment", sentiment as "liked").is("meals.deleted_at", null).order("score", { ascending: false });
  return data!.map((row) => row.meal_id);
};

test("saves a meal between two plates, with checked stations and the usual scores", async () => {
  const me = await someone();
  const first = await save(me);
  const last = await save(me, { above: first });
  const { body } = await send(me, meal({
    above: first, below: last, caption: " solid ", customTitle: "My plate",
    dishSources: { [dish(0).id]: { tab: LUNCH, station: "Global Kitchen" }, [dish(6).id]: { tab: LUNCH, station: "Made up" } },
  }));
  assert.deepEqual(await group(me), [first, body.mealId, last]);
  const list = body.list.filter((plate: { sentiment: string }) => plate.sentiment === "liked");
  assert.deepEqual(list.map((plate: { score: number }) => Number(plate.score)), [0, 1, 2].map((i) => sentimentScore("liked", i, 3)));

  const { data: row } = await admin.from("meals").select("*, meal_dishes(rank_status, dish_id)").eq("id", body.mealId).single();
  assert.equal(row!.caption, "solid");
  assert.equal(row!.custom_title, "My plate");
  assert.deepEqual(row!.meal_dishes.map((d) => d.rank_status), ["ranked", "ranked"]);
  // Only the station that's really on the menu.
  assert.deepEqual(Object.values(row!.plate_title_sources as object), [{ tab: LUNCH, station: "Global Kitchen" }]);
});

test("the same clientId again returns the first meal; at the same time too", async () => {
  const me = await someone();
  const body = meal();
  const replies = await Promise.all(Array.from({ length: 6 }, () => send(me, body)));
  assert.deepEqual(replies.map((r) => r.status), Array(6).fill(201));
  assert.equal(new Set(replies.map((r) => r.body.mealId)).size, 1);
  assert.equal((await group(me)).length, 1);

  // Someone else using the same id gets their own meal.
  const other = await someone();
  assert.notEqual((await send(other, body)).body.mealId, replies[0].body.mealId);

  // Deleted in the meantime: the draft is done, and nothing new is posted.
  await me.db.rpc("soft_delete_meal", { p_meal_id: replies[0].body.mealId });
  const again = await send(me, body);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, "already_saved");
  assert.equal((await group(me)).length, 0);
});

test("a changed list is 409 and saves nothing", async () => {
  const me = await someone();
  const a = await save(me);
  const b = await save(me, { above: a });
  const c = await save(me, { above: b });
  // c moves to the top on the website: a and b are still neighbors, b and c aren't.
  await me.db.rpc("rank_plate", { p_meal_id: c, p_sentiment: "liked", p_position: 0 });
  const stale = await send(me, meal({ above: b, below: c }));
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, "list_changed");
  for (const place of [{ above: null, below: null }, { above: null, below: a }, { above: 999999999, below: null }, { above: a, below: null }]) {
    assert.equal((await send(me, meal(place))).status, 409);
  }
  assert.deepEqual(await group(me), [c, a, b]);
  const between = await save(me, { above: a, below: b });
  assert.deepEqual(await group(me), [c, a, between, b]);
});

test("simultaneous saves to the same spot: one wins", async () => {
  const me = await someone();
  const replies = await Promise.all(Array.from({ length: 5 }, () => send(me, meal())));
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
  assert.equal((await group(me)).length, 1);
});

test("bad meals are refused with a reason", async () => {
  const other = await someone();
  const cases: [unknown, number, string][] = [
    ["nope", 400, "bad_request"],
    [{ ...meal(), above: undefined }, 400, "bad_request"],
    [meal({ clientId: "abc" }), 400, "bad_request"],
    [meal({ foodIds: [] }), 400, "bad_request"],
    [meal({ foodIds: ["x"] as unknown as number[] }), 400, "bad_request"],
    [meal({ dishSources: { 1: "x" } as unknown as ApiSaveMeal["dishSources"] }), 400, "bad_request"],
    [meal({ caption: 5 as unknown as string }), 400, "bad_request"],
    [meal({ caption: "yum\u0000" }), 400, "bad_request"],
    [meal({ customTitle: "half an emoji \ud83d" }), 400, "bad_request"],
    [meal({ sentiment: "loved" as "liked" }), 400, "bad_request"],
    [meal({ serviceDate: addDays(today, 1) }), 400, "bad_request"],
    [meal({ serviceDate: addDays(weekStart(today), -8) }), 400, "bad_request"],
    [meal({ photoPath: `${other.id}/1766500000000.jpg` }), 400, "bad_request"],
    [meal({ hallSlug: "nope" as "ffc" }), 404, "not_found"],
    [meal({ foodIds: [12345] }), 404, "not_on_menu"],
  ];
  for (const [body, status, code] of cases) {
    const reply = await send(user, body);
    assert.equal(reply.status, status, JSON.stringify(body));
    assert.equal(reply.body.error.code, code);
  }
  assert.equal((await api("/meals", { method: "POST", body: JSON.stringify(meal()) })).status, 401);
  assert.deepEqual(await group(user), []);
});

test("blocked words are 422 and save nothing", async () => {
  const term = "zqvxcaption";
  await admin.from("blocked_terms").insert({ term });
  try {
    const reply = await send(user, meal({ caption: `so ${term}!` }));
    assert.equal(reply.status, 422);
    assert.equal(reply.body.error.code, "blocked_text");
    assert.deepEqual(await group(user), []);
  } finally {
    await admin.from("blocked_terms").delete().eq("term", term);
  }
});

test("tagging someone who blocked you leaves them out", async () => {
  const [me, friend, blocker] = [await someone(), await someone(), await someone()];
  await blocker.db.rpc("block_user", { p_user: me.id });
  const mealId = await save(me, { tagged: [friend.id, blocker.id, "junk"] });
  const { data } = await admin.from("meal_tags").select("user_id").eq("meal_id", mealId);
  assert.deepEqual(data!.map((row) => row.user_id), [friend.id]);
});

test("30 meals a day, however they're written", async () => {
  const me = await someone();
  const { data: hall } = await admin.from("dining_halls").select("id").eq("slug", "ffc").single();
  const row = { user_id: me.id, dining_hall_id: hall!.id, meal: "lunch" as const };
  const inserts = await Promise.all(Array.from({ length: 34 }, () => me.db.from("meals").insert(row)));
  assert.equal(inserts.filter(({ error }) => !error).length, 30);
  assert.equal(inserts.filter(({ error }) => error?.code === "SK003").length, 4);
  const reply = await send(me, meal());
  assert.equal(reply.status, 429);
  assert.equal(reply.body.error.code, "too_many");
  // Direct inserts can't backdate or borrow a photo either.
  const other = await someone();
  const mine = { ...row, user_id: other.id };
  assert.ok((await other.db.from("meals").insert({ ...mine, eaten_on: "2026-01-01" })).error);
  assert.ok((await other.db.from("meals").insert({ ...mine, photo_path: `${me.id}/1.jpg` })).error);
  // A meal for someone else is RLS's to refuse, without saying their day is full.
  assert.equal((await other.db.from("meals").insert(row)).error?.code, "42501");
  // And nobody hard-deletes a meal to make room.
  await me.db.from("meals").delete().eq("user_id", me.id);
  assert.equal((await admin.from("meals").select("id").eq("user_id", me.id)).data!.length, 30);
});

test("the website's old calls still work: log_meal, then rank_plate by position", async () => {
  const me = await someone();
  await save(me);
  const { data: hall } = await admin.from("dining_halls").select("id").eq("slug", "ffc").single();
  const { data: food } = await admin.from("dishes").select("id").eq("nutrislice_food_id", dish(0).id).single();
  const logged = await me.db.rpc("log_meal", {
    p_dining_hall_id: hall!.id, p_meal: "lunch", p_dish_ids: [food!.id], p_rank: true, p_eaten_on: today, p_caption: "old tab",
  });
  assert.equal(logged.error, null);
  const ranked = await me.db.rpc("rank_plate", { p_meal_id: logged.data!, p_sentiment: "liked", p_position: 1 });
  assert.equal(ranked.error, null);
  assert.equal((await group(me))[1], logged.data);
});

test("saved dishes: added once, to the right list, only from a real menu", async () => {
  const me = await someone();
  const post = (body: object) => api("/saved-dishes", { method: "POST", user: me, body: JSON.stringify(body) });
  const base = { hallSlug: "ffc", menuTypeSlug: LUNCH, date: addDays(today, 1), foodId: dish(2).id };
  for (let i = 0; i < 2; i++) assert.equal((await post({ ...base, list: "want-to-try" })).status, 201);
  const favorite = await post({ ...base, list: "favorites" });
  assert.equal(favorite.status, 201);
  assert.deepEqual((await me.db.from("dish_alerts").select("dish_id").eq("user_id", me.id)).data, [{ dish_id: favorite.body.dishId }]);
  assert.deepEqual((await me.db.from("dish_favorites").select("dish_id").eq("user_id", me.id)).data, [{ dish_id: favorite.body.dishId }]);
  assert.equal((await post({ ...base, list: "constructor" })).status, 400);
  assert.equal((await post({ ...base, list: "favorites", foodId: 5 })).body.error.code, "not_on_menu");

  // Eating it takes it off Want to try.
  await save(me, { foodIds: [dish(2).id] });
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.deepEqual((await me.db.from("dish_alerts").select("dish_id").eq("user_id", me.id)).data, []);
});

test("sentimentScore matches the SQL sentiment_score", async () => {
  const cases = (["liked", "fine", "disliked"] as const).flatMap((sentiment) =>
    [1, 2, 3, 7, 40].flatMap((size) => [0, Math.floor(size / 2), size - 1].map((index) => ({ sentiment, size, index }))));
  await Promise.all(cases.map(async ({ sentiment, size, index }) => {
    const { data, error } = await admin.rpc("sentiment_score", { p_sentiment: sentiment, p_position: index, p_group_size: size });
    assert.equal(error, null);
    assert.equal(Number(data).toFixed(6), sentimentScore(sentiment, index, size).toFixed(6));
  }));
});
