import assert from "node:assert/strict";
import test from "node:test";
import { guarded, privateJson, readJson } from "./api";

const URL = "http://localhost/api/v1/reports";
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(URL, { method: "POST", body, headers, duplex: "half" } as RequestInit);
/** A body sent in chunks, with no Content-Length. */
function chunked(...chunks: string[]) {
  const bytes = chunks.map((chunk) => new TextEncoder().encode(chunk));
  return new ReadableStream<Uint8Array>({ pull(controller) {
    const next = bytes.shift();
    if (next) controller.enqueue(next);
    else controller.close();
  } });
}
/** What a route that reads the body answers. */
const answer = (request: Request, maxBytes?: number) =>
  guarded(request, async () => privateJson({ body: await readJson(request, maxBytes) }));

test("readJson reads a small JSON object", async () => {
  assert.deepEqual(await readJson(post(JSON.stringify({ a: "😀" }))), { a: "😀" });
  assert.equal(await readJson(post("[1]")), null);
  assert.equal(await readJson(post("{nope")), null);
  assert.deepEqual(await readJson(post(chunked('{"a":', "1}"))), { a: 1 });
});

test("a body over the limit is 413, however it's sent", async () => {
  const big = JSON.stringify({ a: "x".repeat(9000) });
  for (const request of [post(big), post(chunked(big.slice(0, 5000), big.slice(5000)))]) {
    const response = await answer(request);
    assert.equal(response.status, 413);
    assert.equal((await response.json()).error.code, "too_large");
  }
  // Content-Length alone is enough to refuse it.
  assert.equal((await answer(post("{}", { "content-length": "100000" }))).status, 413);
  // Routes that need more say so.
  assert.equal((await answer(post(big), 32 * 1024)).status, 200);
});

test("a thrown refusal of the login is 401, any other throw is 500", async () => {
  const request = new Request(URL);
  const refused = await guarded(request, async () => { throw Object.assign(new Error("JWT expired"), { code: "PGRST303" }); });
  assert.equal(refused.status, 401);
  assert.equal((await refused.json()).error.code, "unauthorized");
  const other = await guarded(request, async () => { throw Object.assign(new Error("boom"), { code: "XX000" }); });
  assert.equal(other.status, 500);
});
