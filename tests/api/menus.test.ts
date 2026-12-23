import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, test } from "node:test";
import { addDays, todayISO } from "@slopkins/core/dates";
import { admin, api, deleteUser, newUser, site, uniqueName, type TestUser } from "./helpers";
import { seedMenus, testDish } from "./menus";

const today = todayISO();
let user: TestUser;
before(async () => {
  await seedMenus();
  user = await newUser(uniqueName());
});
after(() => deleteUser(user));

/** A token like Supabase's, signed with the local project's well-known secret. */
function madeToken(claims: object, secret = "super-secret-jwt-token-with-at-least-32-characters-long") {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

test("config and halls are public, cacheable, and set no cookies or CORS headers", async () => {
  for (const path of ["/config", "/halls"]) {
    const { status, headers } = await api(path);
    assert.equal(status, 200);
    assert.match(headers.get("cache-control")!, /s-maxage=30/);
    assert.equal(headers.get("set-cookie"), null);
    assert.equal(headers.get("access-control-allow-origin"), null);
  }
  const { body } = await api("/halls");
  assert.deepEqual(body.halls.map((hall: { slug: string }) => hall.slug), ["ffc", "nolans", "levering", "blc", "stuce"]);
});

test("menus: nutrition only with a login, and only then uncached", async () => {
  const out = await api(`/halls/ffc/menus?date=${today}`);
  assert.equal(out.status, 200);
  assert.match(out.headers.get("cache-control")!, /s-maxage=30/);
  const [dish] = out.body.tabs[1].dishes;
  assert.equal(dish.name, testDish(0, 1, 0).name);
  assert.equal(dish.calories, null);
  assert.equal(dish.nutrition.protein, null);
  assert.equal("ingredients" in dish, false);

  const signedIn = await api(`/halls/ffc/menus?date=${today}`, { user });
  assert.equal(signedIn.headers.get("cache-control"), "private, no-store");
  assert.equal(signedIn.body.tabs[1].dishes[0].calories, 120);
  assert.equal("ingredients" in signedIn.body.tabs[1].dishes[0], false);
});

test("menus: unknown halls and days outside the window are refused", async () => {
  assert.equal((await api("/halls/nope/menus")).body.error.code, "not_found");
  for (const date of [addDays(today, 40), addDays(today, -40), "soon"]) {
    const { status, body } = await api(`/halls/ffc/menus?date=${date}`);
    assert.equal(status, 400);
    assert.equal(body.error.code, "bad_request");
  }
});

test("a missing, broken, forged or expired token is 401, and cookies don't count", async () => {
  const path = `/halls/ffc/dishes/${testDish(0, 1, 0).id}?date=${today}`;
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: user.id, role: "authenticated", aud: "authenticated", exp: now + 600, iat: now };
  const bad: (string | null)[] = [
    null,
    "Bearer",
    "Bearer x",
    "Bearer a.b.c",
    `Bearer ${"x".repeat(5000)}`,
    `Basic ${user.token}`,
    `Bearer ${user.token.slice(0, -4)}AAAA`,
    `Bearer ${madeToken(claims, "someone else's secret")}`,
    `Bearer ${madeToken({ ...claims, exp: now - 60 })}`,
    `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
    `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
  ];
  for (const Authorization of bad) {
    const { status, body, headers } = await api(path, { headers: Authorization ? { Authorization } : {} });
    assert.equal(status, 401, `accepted: ${Authorization?.slice(0, 30)}`);
    assert.equal(body.error.code, "unauthorized");
    assert.equal(headers.get("cache-control"), "private, no-store");
  }
  const cookie = `sb-127-auth-token=${Buffer.from(JSON.stringify({ access_token: user.token })).toString("base64")}`;
  assert.equal((await fetch(`${site}/api/v1${path}`, { headers: { cookie } })).status, 401);
});

test("dish details: ingredients with a login", async () => {
  const dish = testDish(0, 1, 0);
  const ok = await api(`/halls/ffc/dishes/${dish.id}?date=${today}`, { user });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ingredients, dish.ingredients);
  assert.equal((await api(`/halls/ffc/dishes/123?date=${today}`, { user })).body.error.code, "not_on_menu");
  assert.equal((await api(`/halls/ffc/dishes/abc?date=${today}`, { user })).status, 400);
  assert.equal((await api(`/halls/ffc/dishes/${dish.id}`, { user })).status, 400);
});

test("favorites on today's menus are your own", async () => {
  const dish = testDish(0, 1, 0);
  await admin.from("dishes").upsert({ nutrislice_food_id: dish.id, name: dish.name }, { onConflict: "nutrislice_food_id" });
  const { data: row } = await admin.from("dishes").select("id").eq("nutrislice_food_id", dish.id).single();
  const { error } = await user.db.from("dish_favorites").insert({ user_id: user.id, dish_id: row!.id });
  assert.equal(error, null);
  const other = await newUser(uniqueName());
  try {
    const mine = await api("/activity/favorites", { user });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.serviceDate, today);
    assert.deepEqual(mine.body.items.map((item: { dishName: string }) => item.dishName), [dish.name]);
    assert.deepEqual((await api("/activity/favorites", { user: other })).body.items, []);
    assert.equal((await api("/activity/favorites")).status, 401);
  } finally {
    await deleteUser(other);
  }
});
