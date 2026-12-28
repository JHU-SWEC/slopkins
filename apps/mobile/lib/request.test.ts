import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ApiError, request } from "./request";

const URL = "https://slopkins.example/api/v1/config";

/** Runs `work` with `fetch` answering like `answer`. */
async function withFetch<T>(answer: (init: RequestInit) => Promise<Response>, work: () => Promise<T>) {
  const fetched = mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => answer(init));
  try {
    return await work();
  } finally {
    fetched.mock.restore();
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const code = (work: () => Promise<unknown>) => work().then(() => "ok", (error: unknown) => (error instanceof ApiError ? error.code : "other"));

test("an answer comes back parsed, and an error with its code", async () => {
  assert.deepEqual(await withFetch(async () => json({ minimumVersion: "1.0.0" }), () => request(URL, {}, 1000)), { minimumVersion: "1.0.0" });
  assert.equal(await withFetch(async () => json({ error: { code: "not_found", message: "Gone" } }, 404), () => code(() => request(URL, {}, 1000))), "not_found");
  assert.equal(await withFetch(async () => json({ error: { code: "from_the_future", message: "New" } }, 400), () => code(() => request(URL, {}, 1000))), "failed");
  assert.equal(await withFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }), () => code(() => request(URL, {}, 1000))), "failed");
});

test("a server that never answers is given up on", async () => {
  const never = (init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });
  assert.equal(await withFetch(never, () => code(() => request(URL, {}, 10))), "offline");
});

test("an answer cut off halfway is offline, not a refusal: it may have gone through", async () => {
  const halfway = async (init: RequestInit) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"ok":'));
      init.signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")));
    },
  }), { status: 200 });
  assert.equal(await withFetch(halfway, () => code(() => request(URL, { method: "POST" }, 10))), "offline");
  const dropped = async () => new Response(new ReadableStream({ start: (controller) => controller.error(new TypeError("Network request failed")) }));
  assert.equal(await withFetch(dropped, () => code(() => request(URL, {}, 1000))), "offline");
});
