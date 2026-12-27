import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { deliver } from "@/features/push/deliver";
import { admin, deleteUser, newUser, site, uniqueName, type TestUser } from "./helpers";

// Expo itself is never called: `expo` stands in for it.
let [owner, friend]: TestUser[] = [];
before(async () => {
  [owner, friend] = await Promise.all([newUser(uniqueName()), newUser(uniqueName())]);
});
after(() => Promise.all([deleteUser(owner), deleteUser(friend)]));

const token = () => `ExponentPushToken[${crypto.randomUUID().replaceAll("-", "").slice(0, 22)}]`;
const phones = async () => (await admin.from("push_tokens").select("token").eq("user_id", owner.id)).data!.map((row) => row.token).sort();
const row = async () => (await admin.from("notification_outbox").select("*").eq("user_id", owner.id).single()).data!;

/** Answers with these, in order, and keeps what was asked. */
function expo(...answers: { status?: number; data?: unknown }[]) {
  const asked: { url: string; body: unknown }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    asked.push({ url, body: JSON.parse(init.body as string) });
    const answer = answers.shift();
    if (!answer) throw new TypeError("no network");
    return Response.json({ data: answer.data }, { status: answer.status ?? 200 });
  }) as unknown as typeof fetch;
  return { asked, request };
}

test("a follow is pushed once, to every phone, and dead phones are forgotten", async () => {
  const [good, dead, diesLater] = [token(), token(), token()];
  for (const one of [good, dead, diesLater]) assert.equal((await owner.db.rpc("register_push_token", { p_token: one })).error, null);
  assert.equal((await friend.db.from("follows").insert({ follower_id: friend.id, followee_id: owner.id })).error, null);
  const { id } = await row();

  // Expo is down, then busy: the row waits for another try.
  assert.equal(await deliver(admin, id, expo().request), "later");
  assert.equal(await deliver(admin, id, expo({ status: 503 }).request), "later");
  assert.equal((await row()).sent_at, null);

  // Two calls at once send one push.
  const push = expo();
  const slow = (async (url: string, init: RequestInit) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const messages = JSON.parse(init.body as string) as { to: string }[];
    push.asked.push({ url, body: messages });
    return Response.json({
      data: messages.map(({ to }) => (to === dead ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: `ticket-${to}` })),
    });
  }) as unknown as typeof fetch;
  assert.deepEqual((await Promise.all([deliver(admin, id, slow), deliver(admin, id, slow)])).sort(), ["nothing", "sent"]);
  assert.equal(push.asked.length, 1);
  const messages = push.asked[0].body as { to: string; body: string; data: { path: string } }[];
  assert.deepEqual(messages.map(({ to }) => to).sort(), [good, dead, diesLater].sort());
  assert.equal(messages[0].body, "Started following you");
  assert.match(messages[0].data.path, /^\/u\/[a-z0-9_]+$/);
  assert.deepEqual(await phones(), [good, diesLater].sort());

  // Later, Apple says another phone is gone.
  assert.equal(await deliver(admin, id, expo().request), "nothing");
  await admin.from("notification_outbox").update({ sent_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq("id", id);
  const receipts = expo({ data: { [`ticket-${diesLater}`]: { status: "error", details: { error: "DeviceNotRegistered" } }, [`ticket-${good}`]: { status: "ok" } } });
  assert.equal(await deliver(admin, id, receipts.request), "checked");
  assert.match(receipts.asked[0].url, /getReceipts$/);
  assert.deepEqual(await phones(), [good]);
  assert.equal(await deliver(admin, id, expo().request), "nothing");
});

test("the route needs the secret and only takes a row id", async () => {
  const call = (secret: string | null, body: unknown) => fetch(`${site}/api/internal/push`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(secret !== null && { "X-Webhook-Secret": secret }) }, body: JSON.stringify(body),
  });
  const secret = process.env.PUSH_WEBHOOK_SECRET!;
  assert.ok(secret, "PUSH_WEBHOOK_SECRET is missing from .env.local");
  for (const wrong of [null, "", "nope", `${secret}x`]) assert.equal((await call(wrong, { id: 1 })).status, 401);
  assert.equal((await call(secret, { id: "1" })).status, 400);
  assert.equal((await call(secret, { title: "made up" })).status, 400);
  const answer = await call(secret, { id: 999_999_999 });
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { result: "nothing" });
});
